import { fileURLToPath } from 'node:url'

export const dist = fileURLToPath(new URL('../../docs/.vitepress/dist/', import.meta.url))
const prefix = (process.env.DOCS_BASE || '/').trim().replace(/^\/+|\/+$/g, '')
if (/[?#\\]|(^|\/)\.\.?(\/|$)|:\/\//.test(prefix)) throw new Error('Expected DOCS_BASE like /manual/')
export const base = prefix ? '/' + prefix + '/' : '/'
