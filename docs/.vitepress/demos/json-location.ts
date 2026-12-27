type Range = { start: number; end: number }

// Some engines return an excerpt without an offset. Walk only the valid prefix
// to find the next expected token. JSON.parse remains the sole source of values.
export function syntaxOffset(text: string): number | undefined {
  let i = text.startsWith('\uFEFF') ? 1 : 0
  const primitive = /(?:true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/y
  const chars = /(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[\da-fA-F]{4}))*/y
  function space() {
    while (i < text.length && ' \t\r\n'.includes(text[i])) i++
  }
  function take(token: string) {
    if (text[i] !== token) return false
    i++
    return true
  }
  function quoted() {
    if (!take('"')) return false
    chars.lastIndex = i
    chars.test(text)
    i = chars.lastIndex
    return take('"')
  }
  function value(depth: number): boolean {
    space()
    if (text[i] === '"') return quoted()
    const record = take('{')
    if (!record && !take('[')) {
      primitive.lastIndex = i
      if (!primitive.test(text)) return false
      i = primitive.lastIndex
      return true
    }
    if (depth >= 64) return false
    const close = record ? '}' : ']'
    space()
    if (take(close)) return true
    do {
      if (record) {
        space()
        if (!quoted()) return false
        space()
        if (!take(':')) return false
      }
      if (!value(depth + 1)) return false
      space()
    } while (take(','))
    return take(close)
  }
  if (!value(0)) return i
  space()
  return i < text.length ? i : undefined
}

type Frame = {
  // 数组的下一个下标，或对象正在读取的键。null 表示下一个词是键名。
  key: number | string | null
  range?: Range
}

// DataIssue.path 只允许字段、数组下标和 JSON 字符串键。与 JS 表达式无关。
function parsePath(path: string) {
  if (!path || path.startsWith('.')) return
  const part = /(?:^|\.)[^\s.[\]"\\]+|\[(?:0|[1-9]\d*|"(?:\\.|[^"\\])*")\]/y
  const keys: (string | number)[] = []
  part.lastIndex = path.startsWith('$') ? 1 : 0
  while (part.lastIndex < path.length) {
    const token = part.exec(path)?.[0]
    if (!token) return
    if (token.startsWith('[')) {
      const key: string | number = JSON.parse(token.slice(1, -1))
      if (typeof key === 'number' && !Number.isSafeInteger(key)) return
      keys.push(key)
    } else keys.push(token.startsWith('.') ? token.slice(1) : token)
  }
  return keys
}

/** 原文中的 UTF-16 区间 [start, end)，行列从 1 开始。字段缺失时选中最近的父级。 */
export function locateJson(text: string, path: string): (Range & { line: number; column: number }) | undefined {
  let keys
  try {
    keys = parsePath(path)
    if (!keys) return
    JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return
  }

  // 已校验语法，扫描时只需区分值、键和容器边界。用栈处理深层属性。
  const tokens = /"(?:\\.|[^"\\])*"|[{}[\]]|[^\s,:"{}[\]]+/g
  const stack: Frame[] = []
  let found: Range | undefined
  for (let match; (match = tokens.exec(text)); ) {
    const token = match[0]
    if (token === '}' || token === ']') {
      const range = stack.pop()?.range
      if (range) range.end = tokens.lastIndex
      continue
    }
    const parent = stack.at(-1)
    if (parent?.key === null) {
      parent.key = parent.range ? JSON.parse(token) : ''
      continue
    }

    let range
    if (!parent || (parent.range && parent.key === keys[stack.length - 1])) {
      // 每次命中前缀都重新定位，包括重复键覆盖整个子树的情况。
      range = { start: match.index, end: tokens.lastIndex }
      found = range
    }
    if (parent) parent.key = typeof parent.key === 'number' ? parent.key + 1 : null
    if (token === '{' || token === '[') stack.push({ key: token === '[' ? 0 : null, range })
  }
  if (!found) return
  const lines = text.slice(0, found.start).split(/\r\n?|\n/)
  return { ...found, line: lines.length, column: lines.at(-1)!.length + 1 }
}
