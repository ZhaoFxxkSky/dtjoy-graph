# @dtjoy-graph/model

Shared graph types, validation, normalization, relation IDs, themes and locales. This package has no runtime dependencies. Build the local preview with `pnpm --filter @dtjoy-graph/model build` from the workspace root.

```ts
import { validate, type StrataData } from '@dtjoy-graph/model'

export function errors(data: StrataData) {
  return validate(data).filter(issue => issue.level === 'error')
}
```

Pass the same `StrataData` to `@dtjoy-graph/algorithm` and `@dtjoy-graph/layout`. Use `resolve(data).resolved` when preparing data for multilayer layout.
