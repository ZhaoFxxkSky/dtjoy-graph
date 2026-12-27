import { isLocalizedText, pickText } from './locale.js'
import type { LocalizedText, StrataData } from './types.js'

/** Search the original nodes before any layout, grouping or folding. */
export interface SearchOptions {
  /** All whitespace-separated terms must match the id or a label in any language. */
  query?: string
  /** Exact layer ids. Omit for all layers. An empty list matches none. */
  layers?: readonly string[]
  /** Exact node types. Omit for all types. An empty list matches none. */
  types?: readonly string[]
  /** Language of the returned labels. Does not restrict the search. */
  locale?: string
  /** Maximum hits to return. Omit for all matches, or pass zero to count only. */
  limit?: number
}

export interface SearchHit {
  id: string
  label: string
  layer: string
  type?: string
}

export interface SearchResult {
  /** Number of matches before applying the limit. */
  total: number
  /** Matches in original node order. */
  hits: SearchHit[]
}

const fold = (text: string) => text.normalize('NFKC').toLowerCase()

function filterSet(values: readonly string[] | undefined): Set<string> | undefined {
  if (values === undefined) return undefined
  if (!Array.isArray(values)) throw new TypeError('Search filters must be arrays of strings')
  const set = new Set<string>()
  for (const value of values) {
    if (typeof value !== 'string') throw new TypeError('Search filters must be arrays of strings')
    set.add(value)
  }
  return set
}

function matches(id: string, label: LocalizedText, terms: string[]): boolean {
  if (!terms.length) return true
  const key = fold(id)
  if (terms.every((term) => key.includes(term))) return true
  if (!isLocalizedText(label)) return false
  const names = typeof label === 'string' ? fold(label) : fold(Object.values(label).join(' '))
  return terms.every((term) => key.includes(term) || names.includes(term))
}

/**
 * Matches ids and all localized names, ignoring case and character width. Scans only the
 * node list and never searches attributes. Use validate() separately for graph diagnostics.
 */
export function searchNodes(data: StrataData, options: SearchOptions = {}): SearchResult {
  const { query = '', locale, limit } = options
  if (typeof query !== 'string' || (locale !== undefined && typeof locale !== 'string')) throw new TypeError('Search query and locale must be strings')
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Search limit must be a non-negative integer')
  const layers = filterSet(options.layers)
  const types = filterSet(options.types)
  const terms = fold(query).split(/\s+/).filter(Boolean)
  const result: SearchResult = { total: 0, hits: [] }
  // 一次扫描，超过 limit 的命中只计数，不再解析显示语言或创建结果对象。
  for (const { id, label, layer, type } of data.nodes) {
    if (layers && !layers.has(layer)) continue
    if (types && (type === undefined || !types.has(type))) continue
    if (!matches(id, label, terms)) continue
    result.total++
    if (limit !== undefined && result.hits.length >= limit) continue
    result.hits.push({ id, label: pickText(label, locale) ?? id, layer, ...(type !== undefined ? { type } : {}) })
  }
  return result
}
