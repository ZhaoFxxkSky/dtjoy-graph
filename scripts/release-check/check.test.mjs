import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import test from 'node:test'
import { packageInventory, releaseSteps, runChecks } from './check.mjs'
import { readEvidence, stepEnvironment } from './evidence.mjs'
import { isolatedEnv, withCleanSource } from './source.mjs'
import { packageNames } from '../pack-packages.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'dtjoy-check-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 4 }))
  const root = join(dir, 'test repo')
  mkdirSync(join(root, 'scripts'), { recursive: true })
  const files = ['.gitignore', 'example.ts', 'scripts/check-source.mjs', 'scripts/source-files.txt']
  writeFileSync(join(root, files[0]), '.env\nnode_modules/\n')
  writeFileSync(join(root, files[1]), 'export const value = 1\n')
  copyFileSync(new URL('../check-source.mjs', import.meta.url), join(root, files[2]))
  writeFileSync(join(root, files[3]), files.join('\n') + '\n')
  const git = (...args) => execFileSync('git', args, { cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe'] }).trim()
  git('init', '--quiet', '--template=')
  git('add', ...files)
  return { root, dir, git }
}

test('the release check uses Git content in a separate directory, with no ignored inputs', t => {
  const { root, dir, git } = fixture(t)
  writeFileSync(join(root, '.env'), 'local')
  mkdirSync(join(root, 'node_modules'))
  const tree = git('write-tree')
  const before = readdirSync(dir)
  withCleanSource(root, copy => {
    assert.equal(copy.tree, tree)
    assert.notEqual(copy.cwd, root)
    assert.equal(readFileSync(join(copy.cwd, 'example.ts'), 'utf8').trim(), 'export const value = 1')
    for (const name of ['.env','node_modules','.git']) assert.equal(existsSync(join(copy.cwd, name)), false)
    writeFileSync(join(copy.cwd, 'build-output'), 'temporary')
  }, dir)
  assert.deepEqual(readdirSync(dir), before)
  assert.equal(git('write-tree'), tree)
  assert.equal(existsSync(join(root, 'build-output')), false)
})

test('rejects an unstaged source and cleans up after an interrupted build', t => {
  const { root, dir } = fixture(t)
  assert.throws(() => withCleanSource(root, () => {}, root), /outside the repository/)
  assert.throws(() => withCleanSource(root, () => { throw Error('build failed') }, dir), /build failed/)
  assert.deepEqual(readdirSync(dir), ['test repo'])
  writeFileSync(join(root, 'example.ts'), 'unstaged')
  assert.throws(() => withCleanSource(root, () => assert.fail('must not run'), dir), /stage tracked changes/)
})

test('pnpm cannot resolve tools from the parent workspace through environment paths', () => {
  const repo = join(tmpdir(), 'parent')
  const clean = join(tmpdir(), 'isolated')
  const sibling = join(tmpdir(), 'parent-other')
  const env = isolatedEnv(repo, clean, { Path:[join(repo, 'node_modules', '.bin'), sibling].join(delimiter),
    NODE_PATH:repo, GIT_INDEX_FILE:'old', npm_package_json:'old', INIT_CWD:repo, PLAYWRIGHT_CHANNEL:'msedge' })
  assert.deepEqual(env, { Path:sibling, PWD:clean, INIT_CWD:clean, PLAYWRIGHT_CHANNEL:'msedge' })
})

test('offline installations stay offline and failures stop the sequence with a portable report', () => {
  for (const [id, , ...args] of releaseSteps(true)) {
    if (['install','consumers','packages','guide-apps','declarations'].includes(id)) assert.ok(args.includes('--offline'))
    assert.ok(!args.includes('publish'))
  }
  const report = { steps:[], offline:true }
  const writes = []
  assert.throws(() => runChecks(report, () => writes.push(JSON.stringify(report)), {}, (_, args) => {
    if (args.includes('install')) throw Error('sensitive output')
  }), /sensitive output/)
  assert.equal(writes.length, 2)
  assert.ok(!writes.at(-1).includes('sensitive'))
  assert.deepEqual(report.steps.map(step => [step.id,step.status]), [['inventory','passed'], ['install','failed']])
})

test('split package version drift fails before installation', t => {
  const { root } = fixture(t)
  const write = (name, folder, version) => {
    mkdirSync(folder, { recursive:true })
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, version, private:true }))
  }
  write('dtjoy-graph', root, '1.0.0')
  for (const name of packageNames) write(name, join(root, 'packages', name), '1.0.0')
  assert.equal(packageInventory(root).length, packageNames.length + 1)
  write('vue', join(root, 'packages/vue'), '1.1.0')
  assert.throws(() => packageInventory(root), /version for vue/)
})

test('rejects a different Git tree staged while verification was running', t => {
  const { root, dir, git } = fixture(t)
  assert.throws(() => withCleanSource(root, () => {
    writeFileSync(join(root, 'example.ts'), 'new content')
    git('add', 'example.ts')
  }, dir), /Git index changed/)
  assert.equal(git('show', ':example.ts'), 'new content')
  assert.deepEqual(readdirSync(dir), ['test repo'])
})

test('keeps only counts from complete suites and rejects skipped or empty suites', t => {
  const { root } = fixture(t)
  const file = join(root, 'artifacts', 'browser.json')
  const stats = { expected: 6, unexpected: 0, skipped: 0, flaky: 0 }
  const setStats = patch => writeFileSync(file, JSON.stringify({ stats: { ...stats, ...patch }, log: 'private' }))
  mkdirSync(join(root, 'artifacts'))
  const env = stepEnvironment('browser', root, { PLAYWRIGHT_CHANNEL: 'msedge' })
  assert.equal(env.PLAYWRIGHT_CHANNEL, 'msedge')
  assert.equal(env.PLAYWRIGHT_JSON_OUTPUT_FILE, file)
  setStats({})
  assert.deepEqual(readEvidence('browser', root), { passed: 6 })
  for (const patch of [{ skipped: 1 }, { expected: 0 }, { unexpected: 1 }, { flaky: 1 }]) {
    setStats(patch)
    assert.throws(() => readEvidence('browser', root), /non-empty suite/)
  }
  writeFileSync(join(root, 'artifacts', 'build-and-test.json'), JSON.stringify({
    numPassedTests: 15, numFailedTests: 0, numPendingTests: 0, numTodoTests: 0, testResults: ['private'],
  }))
  assert.deepEqual(readEvidence('build-and-test', root), { passed: 15 })
})

test('guide app verification uses the same browser and offline settings as the installed packages', () => {
  const args = (offline, all) => releaseSteps(offline, all).find(([id]) => id === 'guide-apps')?.slice(1)
  assert.deepEqual(args(false, false), ['pnpm', 'check:guide-apps'])
  assert.deepEqual(args(true, true), ['pnpm', 'check:guide-apps', '--all-browsers', '--offline'])
  assert.equal(stepEnvironment('guide-apps', 'repo', { PLAYWRIGHT_CHANNEL: 'msedge' }).PLAYWRIGHT_CHANNEL, 'msedge')
})

test('the optional browser matrix uses distinct engines without leaking the primary channel', () => {
  const browsers = (channel, all = true) => releaseSteps(true, all, channel).filter(([id]) => id.startsWith('browser'))
  assert.equal(browsers('msedge', false).length, 1)
  assert.deepEqual(browsers('chromium').map(([id]) => id), ['browser', 'browser-firefox', 'browser-webkit'])
  const all = browsers('msedge')
  assert.equal(all.length, 4)
  const env = { PLAYWRIGHT_CHANNEL: 'msedge', DTJOY_TEST_PORT: '5432' }
  for (const [id, , ...args] of all.slice(1)) {
    const current = stepEnvironment(id, 'repo', env)
    assert.equal(current.PLAYWRIGHT_CHANNEL, undefined)
    assert.equal(current.DTJOY_TEST_PORT, env.DTJOY_TEST_PORT)
    assert.equal(current.PLAYWRIGHT_JSON_OUTPUT_FILE, join('repo', 'artifacts', id + '.json'))
    assert.ok(args.includes('--browser=' + id.slice('browser-'.length)))
  }
  assert.equal(stepEnvironment('docs-browser', 'repo', env).PLAYWRIGHT_CHANNEL, 'msedge')
})

test('browser evidence requires the same cases with one passing result per engine', t => {
  const { root } = fixture(t)
  mkdirSync(join(root, 'artifacts'))
  const write = (id, names, projectName, status = 'passed') => {
    const specs = names.map(title => ({
      title, file: 'private.spec.ts', line: 2, column: 1,
      tests: [{ projectName, status: 'expected', results: [{ status }] }],
    }))
    const stats = { expected: names.length, unexpected: 0, skipped: 0, flaky: 0 }
    const suites = [{ title: 'file', specs: [], suites: [{ title: 'group', specs }] }]
    writeFileSync(join(root, 'artifacts', id + '.json'), JSON.stringify({ suites, stats }))
  }
  write('browser', ['one', 'two'], '')
  const read = () => readEvidence('browser-firefox', root)
  write('browser-firefox', ['two', 'one'], 'firefox')
  assert.deepEqual(read(), { passed: 2 })
  write('browser-firefox', ['one', 'different'], 'firefox')
  assert.throws(read, /same test cases/)
  write('browser-firefox', ['one', 'two'], 'webkit')
  assert.throws(read, /requested browser/)
  write('browser-firefox', ['one', 'two'], 'firefox', 'failed')
  assert.throws(read, /successful run/)
})
