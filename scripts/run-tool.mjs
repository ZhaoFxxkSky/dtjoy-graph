import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

// Use the package manager's JS entry directly. Windows .cmd shims cannot be
// launched by execFileSync, and shell interpolation would corrupt some paths.
export function runTool(command, args, options) {
  if (command === 'node') return execFileSync(process.execPath, args, options)
  const entry = process.env.npm_execpath
  const isManager = entry && basename(entry).split('.')[0] === command
  if (isManager && /\.[cm]?js$/.test(entry)) return execFileSync(process.execPath, [entry, ...args], options)
  if (process.platform === 'win32') {
    const bin = command === 'npm' ? 'npm-cli.js' : 'pnpm.mjs'
    for (const prefix of [dirname(process.execPath), dirname(dirname(process.execPath))]) {
      const file = join(prefix, 'node_modules', command, 'bin', bin)
      if (existsSync(file)) return execFileSync(process.execPath, [file, ...args], options)
    }
  }
  return execFileSync(command, args, options)
}
