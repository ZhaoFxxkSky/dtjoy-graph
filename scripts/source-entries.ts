import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import config from '../tsconfig.paths.json' with { type: 'json' }

// Keep the demo, source tests and the compatibility build on the same module identities.
export const project = fileURLToPath(new URL('../', import.meta.url))
export const sources = new Map(Object.entries(config.compilerOptions.paths).map(([key, [path]]) => [key, resolve(project, path)]))
export const sourceAliases = [...sources].map(([key, replacement]) => ({
  find: new RegExp('^' + key.replaceAll('.', '\\.') + '(?=\\?|$)'),
  replacement,
}))
