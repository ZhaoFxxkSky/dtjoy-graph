import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { sourceAliases } from '../scripts/source-entries.ts'

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url))

export default defineConfig({
  define: { __VUE_OPTIONS_API__: true, __VUE_PROD_DEVTOOLS__: false, __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false },
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  resolve: { alias: sourceAliases },
  // 产物里的资源路径用相对的：在线演示部署在 GitHub Pages 的子路径（/dtjoy-graph/）下，放在别的路径下也能用
  base: './',
  server: { port: 5207, strictPort: true },
  // 产物在 demo/dist/；根目录的 dist/ 是库的
  build: { outDir: 'dist', emptyOutDir: true,
    rolldownOptions: { input: { main:page('./index.html'), live:page('./live.html') } },
  },
  // kgdiff 的 WebAssembly 用 new URL(..., import.meta.url) 定位，预构建会把它挪走
  optimizeDeps: { exclude: ['@kgdiff/compute', '@kgdiff/core', '@kgdiff/layout', '@kgdiff/scene'] },
})
