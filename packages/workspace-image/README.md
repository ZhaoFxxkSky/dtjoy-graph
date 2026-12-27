# @dtjoy-graph/workspace-image

Standalone browser image export for an already mounted Vue or React dtjoy-graph workspace. The module can be imported on a server. Rendering requires a browser document and loaded styles.

```ts
import { exportWorkspaceImage } from '@dtjoy-graph/workspace-image'

async function snapshot(host: HTMLElement) {
  const { blob } = await exportWorkspaceImage(host, { format: 'png', scale: 2 })
  return blob
}
```

Images are static. Viewport SVGs may contain off-screen labels. Use PNG for sharing only the visible pixels. PNG is limited to 16,384 pixels per side and 16,777,216 pixels in total.

This local preview has no runtime dependencies. Run `pnpm --filter @dtjoy-graph/workspace-image build` at the workspace root.

MIT. See the license and third-party notices included in the package.
