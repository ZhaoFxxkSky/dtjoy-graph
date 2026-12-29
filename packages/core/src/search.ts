import { isLocalizedText, pickText } from './locale.js'
import type { LocalizedText, StrataData } from './types.js'

/** Search the original nodes before any layout, grouping or folding. */
export interface SearchOptions {
  /** All whitespace-separated terms must match the id or a label in any language. */
  query?: string
  /** Match ordered characters with gaps. Rank exact names, prefixes and substrings before abbreviations. */
  fuzzy?: boolean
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
  /** Input order by default. Fuzzy matches are ranked, with input order breaking ties. */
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

function score(text: string, term: string) {
  if (text === term) return 0
  const at = text.indexOf(term)
  if (at >= 0) return at === 0 ? 1 : 2
  let end = 0, start = -1
  for (const ch of term) {
    const i = text.indexOf(ch, end)
    if (i < 0) return Infinity
    if (start < 0) start = i
    end = i + ch.length
  }
  return 3 + (end - start - term.length) / text.length
}

// Score translations separately so an abbreviation cannot jump between languages.
function rank(id: string, label: LocalizedText, terms: string[]) {
  const fields = [fold(id)]
  if (typeof label === 'string') fields.push(fold(label))
  else if (isLocalizedText(label)) for (const name of Object.values(label)) if (name) fields.push(fold(name))
  let total = 0
  for (const term of terms) {
    let best = Infinity
    for (const field of fields) best = Math.min(best, score(field, term))
    if (!Number.isFinite(best)) return Infinity
    total += best
  }
  return total
}

/**
 * Matches ids and all localized names, ignoring case and character width. Scans only the
 * node list and never searches attributes. Use validate() separately for graph diagnostics.
 */
export function searchNodes(data: StrataData, options: SearchOptions = {}): SearchResult {
  const { query = '', locale, limit } = options
  if (options.fuzzy !== undefined && typeof options.fuzzy !== 'boolean') throw new TypeError('Expected a boolean fuzzy option')
  if (typeof query !== 'string' || (locale !== undefined && typeof locale !== 'string')) throw new TypeError('Search query and locale must be strings')
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 0)) throw new RangeError('Search limit must be a non-negative integer')
  const layers = filterSet(options.layers)
  const types = filterSet(options.types)
  const terms = fold(query).split(/\s+/).filter(Boolean)
  const result: SearchResult = { total: 0, hits: [] }
  const ranked: {node:StrataData['nodes'][number]; score:number}[] = []
  const fuzzy = options.fuzzy && terms.length > 0
  function add({ id, label, layer, type }: StrataData['nodes'][number]) {
    result.hits.push({ id, label: pickText(label, locale) ?? id, layer, ...(type !== undefined ? { type } : {}) })
  }
  for (const node of data.nodes) {
    const { id, label, layer, type } = node
    if (layers && !layers.has(layer)) continue
    if (types && (type === undefined || !types.has(type))) continue
    if (fuzzy) {
      const score = rank(id, label, terms)
      if (!Number.isFinite(score)) continue
      result.total++
      if (limit !== 0) ranked.push({ node, score })
      continue
    }
    if (!matches(id, label, terms)) continue
    result.total++
    if (limit !== undefined && result.hits.length >= limit) continue
    add(node)
  }
  if (ranked.length) for (const {node} of ranked.sort((a,b) => a.score - b.score).slice(0,limit)) add(node)
  return result
}
