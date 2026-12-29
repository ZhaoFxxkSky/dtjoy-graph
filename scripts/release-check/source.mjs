import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path'

function inside(root, path) {
  const rel = relative(root, path)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

/** pnpm puts the caller's binaries on PATH. They must not mask missing tools
 * in the isolated install, even when the source checkout already built. */
export function isolatedEnv(root, cwd, input = process.env) {
  const env = {}
  for (const [key, value] of Object.entries(input)) {
    if (/^(NODE_PATH|GIT_DIR|GIT_INDEX_FILE|GIT_WORK_TREE|npm_config_(local_prefix|workspace_dir)|npm_package_json)$/i.test(key)) continue
    if (key.toUpperCase() === 'PATH') {
      env[key] = value.split(delimiter).filter(path => path && !inside(root, path)).join(delimiter)
    } else env[key] = value
  }
  return { ...env, INIT_CWD: cwd, PWD: cwd }
}

/** Test the exact index that can be committed. Never copy untracked inputs,
 * credentials, parent node_modules, existing dist files or compiler caches. */
export function withCleanSource(root, run, parent = tmpdir()) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  for (const mode of [[], ['--staged']]) {
    execFileSync(process.execPath, ['scripts/check-source.mjs', '--git', ...mode], { cwd: root, stdio: 'inherit' })
  }
  if (git('diff', '--name-only', '--')) throw new Error('Review and stage tracked changes before verifying the release')
  const tree = git('write-tree')
  const base = realpathSync(parent)
  if (inside(realpathSync(root), base)) throw new Error('Set a temporary directory outside the repository')
  const dir = mkdtempSync(join(base, 'dtjoy-release-'))
  try {
    const cwd = join(dir, 'source')
    const env = { ...process.env, GIT_INDEX_FILE: join(dir, 'snapshot.index') }
    const checkout = (...args) => execFileSync('git', args, { cwd: root, env, stdio: 'inherit' })
    checkout('read-tree', tree)
    checkout('checkout-index', '--all', '--prefix=' + cwd.replaceAll('\\', '/') + '/')
    const result = run({ cwd, tree, env: isolatedEnv(root, cwd) })
    if (tree !== git('write-tree')) throw new Error('Git index changed during verification. Verify the new tree again.')
    return result
  } finally {
    if (dirname(dir) !== base) throw new Error('Unexpected release directory')
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  }
}
