import { equal, match, notEqual } from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

const manifest = 'scripts/source-files.txt'
const script = 'scripts/check-source.mjs'
const paths = ['.gitignore', 'index.ts', script, manifest]

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'dtjoy-source-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const write = (file, text) => writeFileSync(join(cwd, file), text)
  const setList = files => write(manifest, files.join('\n') + '\n')
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' })
  const check = (error, ...args) => {
    const result = spawnSync(process.execPath, [script, '--git', ...args], { cwd, encoding: 'utf8' })
    if (error) {
      notEqual(result.status, 0)
      match(result.stderr, error)
    } else equal(result.status, 0, result.stderr)
  }
  mkdirSync(join(cwd, 'scripts'))
  copyFileSync(new URL('./check-source.mjs', import.meta.url), join(cwd, script))
  write('.gitignore', '.env\n*.log\n')
  write('index.ts', 'export {}\n')
  setList(paths)
  return { cwd, git, write, setList, check }
}

test('first commit rehearsal respects ignores, flags unlisted files and leaves no repository behind', t => {
  const { cwd, write, check } = fixture(t)
  write('.env', 'local')
  write('local.log', 'local')
  check()
  write('new file.ts', '')
  check(/Not in .*new file\.ts/)
  equal(existsSync(join(cwd, '.git')), false)
  check(/requires a Git repository/, '--staged')
})

test('rejects ignored sources, local data, duplicates and ambiguous paths', t => {
  const { write, setList, check } = fixture(t)
  write('.gitignore', 'index.ts\n')
  check(/Ignored by Git: "index\.ts"/)
  for (const path of ['.env', 'authorization.ts', '../private', 'docs/public/downloads/old.tgz',
    'docs/.vitepress/.temp/page.js', 'docs/.vitepress/cache/index.js', 'file.key']) {
    setList([...paths, path])
    check(/Invalid source path/)
  }
  for (const path of ['index.ts', 'Index.ts']) {
    setList([...paths, path])
    check(/Duplicate or case-conflicting/)
  }
})

test('index review catches missing files, a changed manifest and forced additions', t => {
  const { git, write, setList, check } = fixture(t)
  git('init', '--quiet', '--template=')
  git('add', ...paths.filter(path => path !== 'index.ts'))
  check(/Missing from index: "index\.ts"/, '--staged')
  git('add', 'index.ts')
  check(null, '--staged')
  setList([...paths].reverse())
  check(/Unstaged changes/, '--staged')
  git('add', manifest)
  write('.env', 'local')
  git('add', '--force', '.env')
  check(/Not in .*\.env/, '--staged')
})
