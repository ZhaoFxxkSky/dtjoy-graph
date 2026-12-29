export type WorkspaceTheme = 'default' | 'ocean' | 'sunset' | 'orchid'

/** Instance-local colors. Supply trusted CSS colors from your application theme. */
export interface WorkspaceTokens {
  background?: string
  grid?: string
  card?: string
  border?: string
  text?: string
  muted?: string
  accent?: string
  active?: string
  edge?: string
  /** Cycles in data.layers order. Explicit node styles take precedence. */
  layerColors?: readonly string[]
}

// Match the legacy stylesheet for token-free SVG consumers.
const presets = {
  defaultDark: ['#0a1421', '#21374a', '#122335', '#35506a', '#57738e', '#edf6ff', '#a3bcd3', '#103d40', '#65e4ce', '#7bc3ff', '#64dfc6', '#c1afff', '#ffbf82', '#fb9cbd'],
  defaultLight: ['#f6f9fc', '#d9e3ed', '#fff', '#b2c5d7', '#7892a9', '#19344d', '#47637c', '#e2f9f3', '#007665', '#2462ae', '#02745f', '#6845ab', '#93420f', '#a7486d'],
  oceanDark: ['#061e32', '#12415d', '#0c314d', '#24618a', '#4c8caf', '#edfaff', '#a2cee2', '#0a4862', '#59dfff', '#79f2db', '#79cfff', '#b5c7ff', '#ffbf82', '#fb9cbd'],
  oceanLight: ['#e7f6ff', '#c4dfef', '#f8fdff', '#9ac6de', '#5091b4', '#123a56', '#356682', '#c2eeff', '#02669c', '#007468', '#08669e', '#4c50a9', '#93420f', '#a7486d'],
  sunsetDark: ['#261724', '#4c2f40', '#402333', '#814863', '#b37280', '#fff5e9', '#edbfc2', '#67342e', '#ffae6b', '#ff98b3', '#ffd084', '#d4adff', '#ffbf82', '#fb9cbd'],
  sunsetLight: ['#fff1ea', '#efd6ca', '#fffbf7', '#e3b7a4', '#b47662', '#532634', '#8d4e48', '#ffddc1', '#a44310', '#b42e5e', '#944003', '#80489b', '#93420f', '#a7486d'],
  orchidDark: ['#1d1436', '#3a2a58', '#322451', '#65488e', '#9277bd', '#fbf5ff', '#d3bce9', '#523473', '#deb2ff', '#8fdaff', '#cdb6ff', '#ffacd6', '#ffbf82', '#fb9cbd'],
  orchidLight: ['#f4efff', '#dfd1f1', '#fdfbff', '#c8b5e1', '#9171ad', '#39204f', '#735888', '#ead9ff', '#7937ad', '#2362ab', '#763fb7', '#a0367f', '#93420f', '#a7486d'],
} as const

/** Make an independent palette for one workspace. Explicit overrides win. */
export function workspaceTokens(theme: WorkspaceTheme = 'default', light = true, overrides: WorkspaceTokens = {}): Required<WorkspaceTokens> {
  const key = (theme + (light ? 'Light' : 'Dark')) as keyof typeof presets
  const [background, grid, card, border, edge, text, muted, active, accent, ...layerColors] = presets[key] ?? presets.defaultLight
  return {
    background: overrides.background ?? background, grid: overrides.grid ?? grid, card: overrides.card ?? card,
    border: overrides.border ?? border, edge: overrides.edge ?? edge, text: overrides.text ?? text,
    muted: overrides.muted ?? muted, active: overrides.active ?? active, accent: overrides.accent ?? accent,
    layerColors: overrides.layerColors?.length ? [...overrides.layerColors] : layerColors,
  }
}

/** Only emit defined variables so partial overrides inherit all other CSS defaults. */
export function workspaceVariables(tokens?: WorkspaceTokens, overview = false): Record<string, string> {
  const vars: Record<string, string> = {}
  if (!tokens) return vars
  const prefix = overview ? '--eco-' : '--ec-'
  const add = (name: string, value?: string) => { if (value !== undefined) vars[prefix + name] = value }
  add('base', tokens.background)
  add('grid', tokens.grid)
  add('card', tokens.card)
  add('border', tokens.border)
  add('line', overview ? tokens.border : tokens.edge)
  add('ink', tokens.text)
  add('muted', tokens.muted)
  add('accent', tokens.accent)
  add('active', tokens.active)
  return vars
}
