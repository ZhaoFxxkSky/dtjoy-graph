import { defineConfig } from 'vitest/config'
import { sourceAliases } from './scripts/source-entries.ts'

// 测试：库的测试直接引 src/ 里的文件；效果页的数据测试经由它引到 dtjoy-graph，按包名指到源码
export default defineConfig({
  resolve: { alias: sourceAliases },
  // 回放的测试要扫完整条时间轴，机器忙的时候 5 秒不够：放宽到 20 秒，免得偶发超时
  test: {
    css: { include: [/workspace\.css/] },
    include: ['tests/**/*.test.{ts,tsx}'],
    testTimeout: 20_000,
    ...(process.env.DTJOY_RELEASE_STEP === 'build-and-test' && {
      reporters: ['default', 'json'],
      outputFile: { json: 'artifacts/build-and-test.json' },
    }),
  },
})
