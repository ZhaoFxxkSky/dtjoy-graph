import { checkImport, type ImportJob, type ImportResult } from './import-graph'

// 每次检查使用独立 Worker。取消时页面直接终止读取、解析和校验。
self.onmessage = async ({ data }: MessageEvent<ImportJob>) => {
  const zh = data.locale === 'zh-CN'
  let text: string
  try {
    text = typeof data.source === 'string' ? data.source :
      new TextDecoder('utf-8', { fatal: true }).decode(await data.source.arrayBuffer())
  } catch {
    postMessage({ error: zh ? '读取失败，请使用 UTF-8 文件。' : 'Cannot read file. Please use UTF-8.' } satisfies ImportResult)
    return
  }
  try {
    postMessage(checkImport(text, data))
  } catch (e) {
    postMessage({ error: e instanceof Error ? e.message : (zh ? '请检查 JSON 格式。' : 'Check the JSON format.') } satisfies ImportResult)
  }
}
