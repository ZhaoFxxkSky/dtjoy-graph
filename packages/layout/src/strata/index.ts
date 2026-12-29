// 布局的公开入口：layoutStrata（整张图）、placeChildren（展开出来的子节点）、unionData（两版合集）。
// 各块在旁边的文件里：primary.ts 主图层力导，aligned.ts 其余层对齐，ring.ts 外圈，importance.ts 重要度，children.ts 子节点，union.ts 合集。
export { layoutStrata } from './strata.js'
export { placeChildren } from './children.js'
export { unionData } from './union.js'
