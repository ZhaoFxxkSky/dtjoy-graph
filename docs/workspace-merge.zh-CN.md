# 工作区三方合并

两个人从同一份工作区开始编辑，一人给节点改名，另一人移动节点，两项改动可以同时保留。如果两个人都改了同一个名称，应用可以展示两个版本，等用户选择后再生成完整工作区。

`mergeGraphWorkspaces(base, local, remote, choices?)` 接收三份 `GraphWorkspace` 快照。用双方最后共同保存的版本作为 `base`，当前草稿作为 `local`，最新共享版本作为 `remote`。函数同步运行，不修改输入，也不读写存储或访问网络。

## 先预览，再选择

```ts
import { createGraphWorkspace, mergeGraphWorkspaces } from 'dtjoy-graph/headless'

const base = createGraphWorkspace({
  version: 2,
  layers: [{ id: 'api', name: '服务' }],
  nodes: [{ id: 'order', layer: 'api', label: '订单' }],
  relations: [],
})
const local = structuredClone(base)
const remote = structuredClone(base)
local.data.nodes[0].label = '订单管理'
remote.data.nodes[0].label = '订单服务'
remote.positions.push({ id: 'order', x: 240, y: 120 })

const preview = mergeGraphWorkspaces(base, local, remote)
const choices = new Map<string, 'local' | 'remote'>()
for (const conflict of preview.conflicts) {
  if (conflict.section === 'nodes' && conflict.id === 'order' && conflict.field === 'label') {
    choices.set(conflict.key, 'local')
  }
}

const result = mergeGraphWorkspaces(base, local, remote, choices)
if (result.workspace) {
  // 保留本地的“订单管理”和远端的坐标 (240, 120)
  console.log(result.workspace.data.nodes[0].label, result.workspace.positions)
} else if (result.invalid) {
  console.warn(result.invalid)
} else {
  console.log(result.conflicts.filter(c => !choices.has(c.key)))
}
```

## 判断结果

`WorkspaceMergeResult` 始终包含完整的 `conflicts` 数组，已经选定的冲突也保留在内。**只有拿到 `workspace` 才能保存结果。**

| 结果 | 应用如何处理 |
| --- | --- |
| 有 `workspace` | 所有冲突都已解决，结果通过校验，可以保存独立快照。 |
| 没有 `workspace`，有 `invalid` | 合并结果不合法。根据错误调整选择或修正输入，再重新合并。 |
| 两者都没有 | 仍有冲突待选。补全 `choices`，对原来的三份快照再次调用。 |

输入快照先经过 `readGraphWorkspace` 校验。输入本身不符合工作区格式时抛出 `TypeError`。如果两份合法编辑组合后出现问题，函数返回 `invalid`。例如本地删掉某个节点，远端新增一条指向它的关系，合并会产生悬空引用。函数不会擅自删边，也不会恢复节点。分组引用、父级环和画框成员重复同样会阻止保存。

每条 `WorkspaceMergeConflict` 都有 `section`、可选的实体 `id` 和显示用的 `field`，以及三个版本的 `base`、`local`、`remote` 值。缺失或删除用 `undefined` 表示，和业务字段中的 `null` 有区别。用返回的 `key` 作为选择表的键，避免自行拼接带有点号的字段名和 ID。只在同一组三份快照上重用选择。共享版本变化后应重新预览。

## 合并画布设置

`canvas` 中的 `mode`、`direction`、`light`、`snap`、`showEdges`、`showLabels` 分别合并。即使共同版本没有 `canvas`，双方第一次添加的不同设置也能同时保留。下面沿用上例的 `base`，本地开启吸附，远端隐藏标签，双方只需确认采用哪种布局。

```ts
const mine = structuredClone(base)
const theirs = structuredClone(base)
mine.canvas = { mode: 'grid', snap: true }
theirs.canvas = { mode: 'radial', showLabels: false }

const plan = mergeGraphWorkspaces(base, mine, theirs)
const layout = plan.conflicts.find(c => c.section === 'canvas' && c.field === 'mode')
if (layout) {
  const decision = new Map<string, 'local' | 'remote'>([[layout.key, 'remote']])
  const merged = mergeGraphWorkspaces(base, mine, theirs, decision)
  console.log(merged.workspace?.canvas)
  // { mode: 'radial', snap: true, showLabels: false }
}
```

画布设置冲突没有实体 `id`。删除设置表示恢复宿主默认值，和显式写入 `false` 不同。删除整个 `canvas` 时也逐项比较。假设共同版本设了 `mode`，一方删除它，另一方修改它，就需要选择这一项。另一方新加的 `snap` 仍会保留。主题 `theme` 和路由 `routing` 独立合并。编辑权限由宿主决定，详见[在宿主应用中恢复画布](./headless.zh-CN.md#在宿主应用中恢复画布)。

## 合并规则

- 节点、层、关系、分组维度、维度内的组和画框按 ID 匹配。关系采用 `relationId`，没有显式 ID 时由源节点、类型和目标节点生成。若要在修改端点或类型后仍匹配原关系，请在共同版本中指定稳定 ID。
- 一方修改、另一方未动时保留修改。双方做出相同修改或同时删除时直接合并。一方删除实体而另一方修改它时整项选择。双方分别新增同 ID 的实体时，即使内容相同也需确认。
- 同一实体按字段合并。节点与关系的 `attrs`、节点的 `groups` 在双方都保留字典时按第一层键合并，比如 `attrs.owner` 和 `attrs.enabled` 可以独立修改。更深的属性值、多语言标签和画框成员数组分别整体比较。对象键的排列无关紧要，数组元素顺序会参与比较。
- `positions` 按节点整体选择一对坐标。节点和关系样式按字段合并，首次分别设置颜色和形状也能合并。`theme` 和 `routing` 各自独立。
- 列表中双方都保留的原有实体单独比较顺序。两边重排结果不同且都改变了原顺序时，需要选择顺序。新增项跟随各自前面的共有实体，插入位置相同时本地新增项在前。
