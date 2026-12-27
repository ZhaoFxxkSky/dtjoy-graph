# Compare dependency impact in CI

[简体中文](#在-ci-中比较依赖影响)

Use Node 24 and pnpm 11.25.0. The CLI imports `@dtjoy-graph/core/headless` and runs without Three.js, Vue, React or a network service. Build core once at the repository root.

```sh
pnpm install --frozen-lockfile
pnpm --filter "@dtjoy-graph/core" build
cd examples/headless
```

Run these commands in `examples/headless`. For a standalone copy, follow the [installation instructions](../README.md#use-one-outside-this-repository) with the core archive only.

```sh
node impact.mjs before.json after.json rules.json
node --test smoke.test.mjs
node impact.mjs before.json after.json rules.json --report review.json --fail-on-change
```

Both graphs use `StrataData` v2. Set the two revision ids and one shared query in [rules.json](rules.json). Consumers point to dependencies, so `incoming` finds consumers of `payments`. Only the relation id changes. The JSON summary on stdout lists both `billing` and `sales_dashboard` under `changed`, with no additions or removals.

The last command writes a new file and intentionally exits with **1**. Without `--fail-on-change`, a successful comparison exits with **0**. The flag makes any addition, removal or evidence change fail CI. Exit **2** means an error, including truncated results or an existing output file. Errors go to stderr.

`--report` writes a two-revision bundle `{ format: "impact-review-v1", before, after, diff }`. Verify each nested report with `readImpactReport` against its own graph and expected revision. Check both queries against your rules and recompute `compareImpact` as in [the smoke test](smoke.test.mjs). The bundle contains ids and rules. Check them before sharing.

## 在 CI 中比较依赖影响

使用 Node 24 和 pnpm 11.25.0。在仓库根目录安装依赖并构建一次 `@dtjoy-graph/core`，再进入 `examples/headless` 运行上面的比较和测试命令。CLI 使用 `@dtjoy-graph/core/headless`，无需 Three.js、Vue、React 或网络服务。外部项目按[独立安装说明](../README.md#在仓库外运行)安装 core 压缩包，再复制两个 `.mjs` 文件和三份示例 JSON 即可运行。

两版图都使用 `StrataData` v2。在 [rules.json](rules.json) 填写两个版本号和一套查询规则。示例中的边从使用方指向依赖，沿 `incoming` 反查支付表的使用方。两版只改了一条关系的 id。标准输出的 JSON 摘要中，`added` 和 `removed` 均为空，但账单服务和销售看板的路径证据都发生变化，因此 `changed` 包含 `billing` 和 `sales_dashboard`。

成功时退出码为 **0**。最后一条命令启用 `--fail-on-change`，只要有新增、移除或证据变化就返回 **1**，仍会先写出报告。退出码 **2** 表示执行失败，例如结果被截断或输出文件已存在。错误写入标准错误流。

`--report` 写入双版本复核文件。分别将 `before` 和 `after` 传给 `readImpactReport`，用各自的图数据和预期版本号校验。再核对两份查询规则并重新执行 `compareImpact`，详见[冒烟测试](smoke.test.mjs)。分享前请检查文件中的标识符和规则。
