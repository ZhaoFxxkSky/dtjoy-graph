import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const manifest = 'scripts/source-files.txt'
const inRepo = existsSync(join(root, '.git'))
const staged = process.argv.includes('--staged')
const review = process.argv.includes('--git') || staged
const forbidden = /(^|\/)(?:\.\.?|\.env[^/]*|\.npmrc|\.git|\.local|dist|artifacts|node_modules|testData|test-results|__MACOSX|authorization\.ts)(\/|$)/i
const generated = /^docs\/(?:public\/(?:downloads|previews|source)|\.vitepress\/(?:\.temp|cache))\/|\.(?:tgz|tsbuildinfo|log|local|pem|key|pfx|p12)$/i

function sourceFiles() {
  const files = new Set()
  const names = new Set()
  const lines = readFileSync(join(root, manifest), 'utf8').split(/\r?\n/)
  if (lines.at(-1) === '') lines.pop()
  for (const file of lines) {
    if (!file || file !== file.trim() || /[:\\*?[\]\0]/.test(file) || file.startsWith('/') || forbidden.test(file) || generated.test(file)) {
      throw new Error('Invalid source path: ' + JSON.stringify(file))
    }
    const key = file.normalize('NFC').toLowerCase()
    if (names.has(key)) throw new Error('Duplicate or case-conflicting source path: ' + file)
    names.add(key)
    const src = join(root, file)
    if (!lstatSync(src).isFile() || relative(root, realpathSync(src)).split(sep).join('/') !== file) {
      throw new Error('Not a regular project file: ' + file)
    }
    files.add(file)
  }
  if (!files.has(manifest)) throw new Error('The source list must include ' + manifest)
  return files
}

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

function gitFiles() {
  const list = (...args) => new Set(git(...args).split('\0').filter(Boolean))
  if (staged) {
    if (!inRepo) throw new Error('--staged requires a Git repository at the project root')
    if (git('diff', '--name-only', '--', manifest)) throw new Error('Unstaged changes in ' + manifest)
    const entries = list('ls-files', '--stage', '-z')
    const paths = new Set()
    for (const entry of entries) {
      const path = entry.slice(entry.indexOf('\t') + 1)
      if (!/^100(?:644|755) [a-f0-9]+ 0\t/.test(entry)) throw new Error('Non-regular or conflicted index entry: ' + path)
      paths.add(path)
    }
    return paths
  }
  const args = ['ls-files', '-z', '--cached']
  if (review) args.push('--others', '--exclude-standard')
  if (inRepo) return list(...args)

  // Rehearse the first add using Git's own ignore semantics, without writing to the project.
  const temp = mkdtempSync(join(tmpdir(), 'dtjoy-graph-git-'))
  try {
    git('init', '--quiet', '--bare', '--template=', temp)
    return list('--git-dir=' + temp, '--work-tree=' + root, ...args)
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}

const files = sourceFiles()
if (inRepo || review) {
  const candidates = gitFiles()
  const errors = []
  for (const file of candidates) if (!files.has(file)) errors.push('Not in ' + manifest + ': ' + JSON.stringify(file))
  if (review) {
    for (const file of files) if (!candidates.has(file)) {
      errors.push((staged ? 'Missing from index: ' : 'Ignored by Git: ') + JSON.stringify(file))
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
  if (review) console.log('Matched', candidates.size, staged ? 'Git index entries' : 'Git candidates')
}
console.log('Checked', files.size, 'source paths')
if (process.argv.includes('--stage')) {
  mkdirSync(join(root, 'artifacts'), { recursive: true })
  const dir = mkdtempSync(join(root, 'artifacts/source-'))
  for (const file of files) {
    const dest = join(dir, file)
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(join(root, file), dest)
  }
  console.log(dir)
}
