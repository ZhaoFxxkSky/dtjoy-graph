#!/usr/bin/env node
// 类型声明的兼容矩阵（先跑 pnpm build）：把打出来的包装进临时目录，在几个 TypeScript × @types/three 的版本组合、
// 两种 moduleResolution（bundler、nodenext）下，skipLibCheck: false 引入全部入口做类型检查。
// 要联网装包，比较慢，不进 CI 的必跑步骤：pnpm check:types-compat
//
// 失败的组合再分别只引入 three 或 Vue 做对照。只豁免对照项目能复现的同一条第三方声明报错。
//
// 参数：--ts 5.2,5.6,latest  --three 0.160,0.170,0.187  --keep（留下临时目录）
import { spawnSync } from 'node:child_process'
import { runTool } from './run-tool.mjs'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordEvidence } from './release-check/evidence.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { devDependencies } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1].split(',') : def
}
const TS = arg('ts', ['5.2', '5.6', 'latest'])
const THREE = arg('three', ['0.160', '0.170', '0.187'])
const MODES = ['bundler', 'nodenext']
const keep = process.argv.includes('--keep')

const work = mkdtempSync(join(tmpdir(), 'dtjoy-graph-compat-'))
process.on('exit', () => {
  if (keep) console.log(`\n临时目录留着：${work}`)
  else rmSync(work, { recursive: true, force: true, maxRetries: 3 })
})
const run = (cmd, args, cwd) => runTool(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })

// 1. 打包：和发出去的一样
run('pnpm', ['pack', '--pack-destination', work], ROOT)
const tgz = readdirSync(work).find((f) => f.endsWith('.tgz'))
if (!tgz) throw new Error('Missing tarball')

// 与 check:pack 共用同一组类型用例。
const CHECKS = ['check.ts', 'check-vue.ts', 'check-image.ts']
const CONTROL = `import type { Scene, Group, WebGLRenderer } from 'three'\nexport type T = [Scene, Group, WebGLRenderer]\n`
const VUE_CONTROL = `import { h } from 'vue'\nexport type H = typeof h\n`

const tsconfig = (mode, files) => ({
  compilerOptions: {
    target: 'ES2022',
    lib: ['ES2022', 'DOM', 'DOM.Iterable'],
    module: mode === 'bundler' ? 'ESNext' : 'NodeNext',
    moduleResolution: mode === 'bundler' ? 'bundler' : 'NodeNext',
    jsx: 'react-jsx',
    strict: true,
    noEmit: true,
    skipLibCheck: false,
    types: [],
  },
  files,
})

const diagnostics = (out) =>
  out
    .split('\n')
    .filter((l) => /error TS\d+/.test(l))
    .map((l) => l.replaceAll('\\', '/').trim())

const results = []
for (const three of THREE) {
  // 2. 每个 @types/three 版本装一次：几个 TypeScript 版本用别名装在一起
  const dir = join(work, `three-${three}`)
  mkdirSync(dir)
  const deps = {
    'dtjoy-graph': `file:../${tgz}`,
    '@types/three': `~${three}.0`,
    three: `~${three}.0`,
    '@types/react': '^19.0.0',
    react: '^19.0.0',
    'react-dom': '^19.0.0',
    vue: devDependencies.vue,
    '@kgdiff/core': '^0.12.3',
    '@kgdiff/scene': '^0.12.3',
    '@kgdiff/compute': '^0.12.3',
  }
  for (const ts of TS) deps[`ts-${ts}`] = `npm:typescript@${ts === 'latest' ? 'latest' : `~${ts}.0`}`
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'compat', private: true, type: 'module', dependencies: deps }, null, 2))
  // 每组独立解析依赖，沿用仓库对同一批 @kgdiff 版本的豁免，不改用户配置。
  writeFileSync(join(dir, 'pnpm-workspace.yaml'), `packages: []
minimumReleaseAgeExclude:
  - '@kgdiff/compute@0.12.3'
  - '@kgdiff/core@0.12.3'
  - '@kgdiff/layout@0.12.3'
  - '@kgdiff/scene@0.12.3'
`)
  process.stdout.write(`安装 @types/three ${three} …`)
  run('pnpm', ['install', '--ignore-scripts', '--no-frozen-lockfile', ...(process.argv.includes('--offline') ? ['--offline'] : [])], dir)
  console.log(' 好了')
  for (const file of CHECKS) copyFileSync(join(ROOT, 'scripts/pack-types', file), join(dir, file))
  writeFileSync(join(dir, 'control.ts'), CONTROL)
  writeFileSync(join(dir, 'vue-control.ts'), VUE_CONTROL)
  const threeVersion = JSON.parse(run('node', ['-p', 'JSON.stringify(require("@types/three/package.json").version)'], dir))
  for (const ts of TS) {
    const tsc = join(dir, 'node_modules', `ts-${ts}`, 'bin', 'tsc')
    const tsVersion = run('node', [tsc, '-v'], dir).trim().replace('Version ', '')
    for (const mode of MODES) {
      const check = (file, files = [`${file}.ts`]) => {
        const cfg = join(dir, `tsconfig.${file}.${ts}.${mode}.json`)
        writeFileSync(cfg, JSON.stringify(tsconfig(mode, files), null, 2))
        const r = spawnSync(process.execPath, [tsc, '-p', cfg, '--pretty', 'false'], { cwd: dir, encoding: 'utf8' })
        if (r.error) throw r.error
        const out = (r.stdout ?? '') + (r.stderr ?? '')
        const errors = diagnostics(out)
        if (r.status !== 0 && !errors.length) throw new Error('tsc failed: ' + out.slice(0, 1000))
        return errors
      }
      const errors = check('check', CHECKS)
      const upstream = new Map()
      if (errors.length) {
        for (const [file, label] of [['control', '@types/three'], ['vue-control', 'vue']]) {
          for (const error of check(file)) {
            if (error.includes('node_modules/')) upstream.set(error, label)
          }
        }
      }
      const ownErrors = errors.filter(error => !upstream.has(error))
      const source = [...new Set(errors.map(error => upstream.get(error)).filter(Boolean))].join(' + ')
      const ok = !errors.length
      const blockedBy = ownErrors.length ? '' : source
      results.push({ ts: tsVersion, three: threeVersion, mode, ok, blockedBy, errors: (ownErrors.length ? ownErrors : errors).slice(0, 3) })
      console.log(`  TS ${tsVersion.padEnd(7)} @types/three ${threeVersion.padEnd(8)} ${mode.padEnd(9)} ${ok ? '通过' : blockedBy ? '失败（' + blockedBy + ' 自身）' : '失败'}`)
    }
  }
}

// 3. 汇总
console.log('\n| TypeScript | @types/three | bundler | nodenext |\n|---|---|---|---|')
const cell = (r) => (r.ok ? 'pass' : r.blockedBy ? `fail (${r.blockedBy} itself)` : 'FAIL')
for (const three of [...new Set(results.map((r) => r.three))])
  for (const ts of [...new Set(results.map((r) => r.ts))]) {
    const row = results.filter((r) => r.ts === ts && r.three === three)
    if (row.length) console.log(`| ${ts} | ${three} | ${cell(row.find((r) => r.mode === 'bundler'))} | ${cell(row.find((r) => r.mode === 'nodenext'))} |`)
  }
const failed = results.filter((r) => !r.ok)
for (const r of failed) {
  console.log(`\nTS ${r.ts} × @types/three ${r.three} × ${r.mode}${r.blockedBy ? '（对照文件复现 ' + r.blockedBy + ' 声明问题）' : ''}：`)
  for (const e of r.errors) console.log(`  ${e}`)
}
recordEvidence('declarations', results.map(({ ts, three, mode, ok }) => ({ typescript: ts, typesThree: three, mode, ok })))
process.exit(failed.some((r) => !r.blockedBy || process.argv.includes('--strict')) ? 1 : 0)
