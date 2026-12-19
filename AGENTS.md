# 项目技术上下文

## Architecture

- `src/lib/engine.ts` 是纯 TypeScript 路由引擎，不引入 React 或任何浏览器专属 API，目标是可原样被 Node / Edge Function 复用。修改它时保持零框架依赖。
- 引擎本身无状态：`runChain` 接收 `bans` / `strikes` 等运行时状态并通过 `keyPatch` / `newBans` / `strikes` 返回增量，持久化由调用方负责（前端是 `src/lib/store.ts`）。
- 真实调用与演示调用共用同一条 `runChain` 主流程，只在单次请求那里分叉（`callUpstream` / `callSimulated`），保证演示轨迹与真实行为一致。
- 状态管理没有引入状态库：`useSyncExternalStore` 订阅一份 localStorage 快照，`mutate(draft => ...)` 在深拷贝草稿上改完再整体提交，避免半更新。
- 全部配置（含密钥明文）只落 localStorage，键名 `relaydeck.state.v1`；导出/导入在「部署交付」面板。

## Lessons

- 浏览器直连上游 `/chat/completions` 受 CORS 限制，真实模式在未开放跨域的服务商上会被浏览器拦截；需要稳定生产流量时必须把引擎挪到服务端或 Edge Function。
- `engine.ts` 的错误变量必须声明在节点循环外层，循环内的 `lastError` 出了 for 作用域就取不到；链级兜底错误用独立的 `chainError` 累计。
- 列表卡片标题使用 `truncate` 会把较长的接入点名截成「OpenAI …」，改为 `break-words` + `min-w-0` 才能在有右侧操作按钮时完整显示。
- 提交到 GitHub 前要确认 `skills/`、`.websearch/` 这类平台工具产物已进 `.gitignore`，否则会被一起推送出去。
