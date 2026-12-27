// Inspect the generated HTML, including the VitePress navigation and rendered Vue components.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse, parseCache } from 'vue/compiler-sfc'
import { packageArchives } from './pack-packages.mjs'

const dist = fileURLToPath(new URL('../docs/.vitepress/dist/', import.meta.url))
const origin = 'https://docs.invalid'
const prefix = (process.env.DOCS_BASE || '/').trim().replace(/^\/+|\/+$/g, '')
if (/[?#\\]|(^|\/)\.\.?(\/|$)|:\/\//.test(prefix)) throw new Error('DOCS_BASE must be a path such as /manual/')
const base = new URL(prefix ? '/' + prefix + '/' : '/', origin)
const files = new Set()
const pages = new Map()
const errors = []
let checked = 0, fragments = 0

// Use exact output names even on case-insensitive filesystems. Never use a URL as a disk path.
function inventory(folder) {
  for (const entry of readdirSync(join(dist, folder), { withFileTypes: true })) {
    const file = folder + entry.name
    if (entry.isDirectory()) inventory(file + '/')
    else if (entry.isFile()) files.add(file)
  }
}

function inspect(file) {
  const ids = new Set(), links = []
  const html = readFileSync(join(dist, file), 'utf8')
  // v-pre preserves literal text and attributes. The existing Vue parser decodes
  // character references and excludes comments, inline scripts and escaped code.
  const parsed = parse('<template v-pre>' + html + '</template>', { sourceMap: false })
  parseCache.clear()
  for (const err of parsed.errors) errors.push(file + ':' + (err.loc?.start.line ?? 1) + ' ' + err.message)
  function visit(node) {
    if (node.tag) {
      const tag = node.tag.toLowerCase()
      const attrs = Object.fromEntries(node.props.map(p => [p.name.toLowerCase(), p.value?.content ?? '']))
      if (attrs.id) ids.add(attrs.id)
      if (tag === 'a' && attrs.name) ids.add(attrs.name)
      function add(key, page = false) {
        if (Object.hasOwn(attrs, key)) links.push({ value: attrs[key], line: node.loc.start.line, page })
      }
      if (tag === 'a' || tag === 'area') add('href', !Object.hasOwn(attrs, 'download'))
      if (['img', 'script', 'iframe', 'audio', 'video', 'source'].includes(tag)) add('src')
      if (tag === 'video') add('poster')
      if (tag === 'link' && /\b(?:stylesheet|preload|modulepreload|icon)\b/i.test(attrs.rel)) add('href')
    }
    for (const child of node.children ?? []) visit(child)
  }
  if (parsed.descriptor.template?.ast) visit(parsed.descriptor.template.ast)
  else errors.push(file + ' could not be parsed')
  return { ids, links }
}

function targetFile(path, page) {
  if (files.has(path)) return path
  if (!page) return
  // Clean URLs can represent a page or an index. Assets and downloads require an exact match.
  if (!path.endsWith('/') && files.has(path + '.html')) return path + '.html'
  const index = (path && !path.endsWith('/') ? path + '/' : path) + 'index.html'
  if (files.has(index)) return index
}

function verify(source, link) {
  const value = link.value.trim()
  if (!value) throw new Error('empty URL')
  const url = new URL(value, source)
  const host = url.hostname.replace(/\.$/, '')
  if (/(^|\.)localhost$|^127\.|^0\.0\.0\.0$|^\[::1?\]$/.test(host)) throw new Error('local development address')
  if (['javascript:', 'file:'].includes(url.protocol)) throw new Error('unsupported URL scheme')
  if (url.origin !== origin) return
  checked++
  const path = decodeURIComponent(url.pathname)
  const root = decodeURIComponent(base.pathname)
  if (!path.startsWith(root) && path !== root.slice(0, -1)) throw new Error('outside DOCS_BASE ' + root)
  const name = path.slice(root.length)
  const target = targetFile(name, link.page)
  if (!target) throw new Error('missing file ' + (name || 'index.html'))
  // Preview pages are standalone applications with their own client-side routes.
  if (!url.hash || !pages.has(target)) return
  const id = decodeURIComponent(url.hash.slice(1).split(':~:')[0])
  if (!id || id.toLowerCase() === 'top') return
  fragments++
  if (!pages.get(target).ids.has(id)) throw new Error('missing anchor #' + id + ' in ' + target)
}

inventory('')
const downloads = new Set((await packageArchives(true)).map(({ archive }) => 'downloads/' + archive))
for (const file of downloads) if (!files.has(file)) errors.push('Missing archive ' + file)
for (const file of [...files].sort()) {
  if (file.startsWith('downloads/') && file.endsWith('.tgz') && !downloads.has(file)) errors.push('Unexpected archive ' + file)
  if (/\.html$/i.test(file) && !file.startsWith('previews/')) pages.set(file, inspect(file))
}
if (!pages.has('index.html')) errors.push('Missing documentation index.html in ' + dist)
for (const [file, { links }] of pages) {
  const source = new URL(file.split('/').map(encodeURIComponent).join('/'), base)
  for (const link of links) {
    try {
      verify(source, link)
    } catch (error) {
      errors.push(file + ':' + link.line + ' ' + JSON.stringify(link.value) + ' — ' + error.message)
    }
  }
}
console.log('Documentation links checked:', pages.size, 'pages,', checked, 'local targets,', fragments, 'anchors')
if (errors.length) {
  console.error('Documentation link check failed (' + errors.length + '):\n' + errors.join('\n'))
  process.exitCode = 1
}
