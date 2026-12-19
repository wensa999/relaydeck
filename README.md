# RelayDeck · 轻量多模型网关控制台

一个纯前端的 OpenAI 兼容网关管理台：把多家 API、多个 key、多条调用链和封禁策略可视化地管起来。无需数据库、无需后端进程，克隆下来 `pnpm install && pnpm run dev` 就能用。

核心路由逻辑（`src/lib/engine.ts`）是不依赖 React 的纯 TypeScript 模块，可以直接拿到 Node 服务、Serverless / Edge Function 里复用。

## 功能特性

| 能力 | 说明 |
| --- | --- |
| 多接入点 | 任意 OpenAI 兼容 API（OpenAI、DeepSeek、Moonshot、通义、智谱、OpenRouter、本地 vLLM…），内置常见服务商预设 |
| 同源多密钥 | 一家 API 可挂多个 key，支持三种取用策略：轮询（round-robin）、最少失败优先（least-fails）、粘滞（sticky，利于上游 prompt 缓存） |
| 密钥级冷却 | 单个 key 连续失败 2 次自动冷却 60 秒，期间优先用其他 key；全部冷却时回退到最早解冻的那个，避免整条线路空转 |
| 调用链回退 | 一条链按顺序编排多个「接入点 + 模型」节点，前一个失败自动切下一个，支持拖拽排序、单节点启停、独立超时 |
| 阶梯封禁 | 同一节点累计失败达到阈值后封禁，时长按 `基础时长 × 倍率^(等级-1)` 递增，带抖动与上限，30 分钟未复发自动降回一级 |
| 封禁即跳过 | 处于封禁期的节点在调用链里直接标记 `skipped` 跳过，不产生上游请求 |
| 演练模式 | 按节点设定的失败概率在本地模拟 429/503/500/408/401，用来演示回退与封禁，不花真实额度 |
| 真实模式 | 浏览器直连上游 `/chat/completions`，返回真实模型输出 |
| 可视化排障 | 调试台实时展示每次尝试（命中哪个 key、状态码、错误、耗时）、最终返回与历史日志回放 |
| 可移植 | 整份配置（接入点/密钥/调用链/策略）可导出为 JSON，粘回去即恢复；本地存储键名 `relaydeck.state.v1` |

设计上参考了 LiteLLM 等成熟网关的实践：顺序 fallbacks、cooldown 与 allowed fails、retry 与 fallback 分离、抖动防雪崩、以及 sticky key 对上游缓存友好。

## 技术栈

- **运行时**：React 19 + TypeScript 5.8
- **构建**：Vite 7
- **路由**：TanStack Router（文件路由，`src/routes/index.tsx` 为 `/`）
- **样式**：Tailwind CSS v4（`@theme` 定义语义色 token）+ shadcn/ui 组件 + lucide-react 图标
- **状态**：原生 `useSyncExternalStore` + localStorage，无额外状态库
- **引擎**：纯函数式 TypeScript，零框架依赖

## 快速开始

```bash
# 安装依赖
pnpm install

# 开发模式（默认端口 3015，可在 package.json 的 dev 脚本中修改）
pnpm run dev

# 生产构建，产物在 dist/
pnpm run build

# 本地预览构建产物
pnpm run preview

# 仅做类型检查
pnpm run typecheck
```

构建产物是纯静态文件，可直接丢到 Nginx、对象存储、Vercel、Netlify、GitHub Pages 等任意静态托管上。

### 上手四步

1. **接入点**：新增一条接入点，填 OpenAI 兼容的 base url（如 `https://api.openai.com/v1`），再往里加一个或多个 key。
2. **调用链**：新建链，把「接入点 + 模型」加成节点，拖拽决定优先级顺序。
3. **调试台**：先用演练模式跑一次，看回退轨迹是否符合预期；确认后切真实模式，用真实 key 打通。
4. **封禁策略**：按业务容忍度调失败阈值、一级时长、递增倍率与上限。

## 目录结构

```
src/
├── lib/
│   ├── engine.ts      # 核心：多 key 选择 / 节点回退 / 封禁计算 / 真实与模拟调用
│   ├── types.ts       # 全部数据模型（密钥、接入点、节点、链、封禁、日志、设置）
│   ├── defaults.ts    # 默认策略与演示数据
│   ├── store.ts       # localStorage 持久化 + useSyncExternalStore 订阅
│   ├── format.ts      # 时间、时长、脱敏等纯工具函数
│   └── site.ts        # 品牌、导航、服务商预设等站点常量
├── components/
│   ├── AppShell.tsx   # 侧栏 / 移动端标签导航外壳
│   ├── ui-kit.tsx     # Panel、Pill、Meter、Field 等基础展示组件
│   └── panels/        # 总览、接入点、调用链、封禁、调试台、部署交付
└── routes/
    ├── index.tsx      # 单页应用入口，按 tab 装配面板
    └── __root.tsx     # 主题（固定暗色）与全局布局
```

## 引擎复用

`src/lib/engine.ts` 只依赖 `types.ts` 和 `format.ts`，没有任何浏览器或框架 API（`fetch`、`AbortController`、`setTimeout` 在 Node 18+ 与 Edge Runtime 都可用），可以原样搬到服务端。

### 导出的核心 API

| 导出 | 作用 |
| --- | --- |
| `runChain(input: RunInput): Promise<RunResult>` | 执行一条调用链：跳过封禁节点、选 key、失败回退、累计失败计数与封禁 |
| `applyRunResult(state, chain, prompt, result): CallLog` | 把一次运行结果写回状态（key 统计、封禁记录、失败计数、日志），原地修改 state |
| `pickKey(endpoint, strategy, now?): ApiKey \| null` | 单独取一个可用 key，策略可选 `round-robin` / `least-fails` / `sticky` |
| `computeBan(prev, settings, now, ctx): BanRecord` | 计算下一次封禁记录（等级递增、抖动、封顶） |
| `banDurationForLevel(level, settings): number` | 预估某等级的封禁时长，用于前端阶梯展示 |

### 最小示例（Node / Edge Function）

```ts
import { runChain, applyRunResult } from "./src/lib/engine";
import { createDefaultState } from "./src/lib/defaults";

const state = createDefaultState();      // 换成你自己的配置即可
const chain = state.chains[0]!;

const result = await runChain({
  chain,
  endpoints: state.endpoints,
  settings: state.settings,
  bans: state.bans,
  strikes: state.strikes,
  prompt: "用一句话解释什么是幂等",
  simulate: false,                        // false = 真实请求上游
  onAttempt: (a) => {
    console.log(`[${a.status}] ${a.model} @ ${a.endpointName} key=${a.keyLabel} ${a.error ?? a.note ?? ""}`);
  },
});

if (result.ok) {
  console.log(result.text);
} else {
  console.error(result.error);
}

// 想要持久化统计与封禁，就把结果合并回去
applyRunResult(state, chain, "用一句话解释什么是幂等", result);
```

`RunInput` 里的 `bans` 与 `strikes` 是**运行时状态**，需要由调用方保存（存数据库、Redis、内存都行）。引擎本身无状态，同样的输入永远得到可预测的行为，方便多实例共享。

`.ts` 源码在 Node 里可以直接用 `tsx` 运行，或用 esbuild / tsc 打包后再跑。

### 封禁策略参数

| 字段 | 默认值 | 含义 |
| --- | --- | --- |
| `failThreshold` | `2` | 累计失败多少次触发封禁 |
| `baseBanMs` | `60000` | 一级封禁时长（1 分钟） |
| `banFactor` | `2` | 每升一级时长翻倍：1m → 2m → 4m → 8m → 16m… |
| `maxBanMs` | `21600000` | 封禁上限（6 小时） |
| `jitter` | `0.15` | 时长随机浮动 ±15%，避免同一时刻集中解封打爆上游 |
| `retryPerNode` | `0` | 单节点内重试次数，0 表示失败立即切下一个模型 |
| `keyStrategy` | `round-robin` | key 取用策略 |
| `requestTimeoutMs` | `30000` | 默认单次请求超时 |

同一节点两次封禁间隔超过 30 分钟，等级会重新从 1 开始计，避免偶发故障被永久累积。

## 数据与安全

- 所有配置（含 key 明文）只保存在浏览器 localStorage，不会上传到任何服务器；换设备请用「部署交付 → 导出配置」再导入。
- 导出的 JSON 提供「完整」与「脱敏」两种模式，分享排障时用脱敏版。
- 本仓库不含任何真实密钥，演示数据里的 key 均为占位字符串。

## 已知限制

- **真实模式受 CORS 约束**：浏览器直连上游时，如果对方服务未开放跨域，请求会被浏览器拦下。生产环境建议把 `engine.ts` 放到自己的服务端或 Edge Function 里跑，前端只调自己的接口。
- **状态不跨设备共享**：localStorage 是单浏览器存储。多实例/多人协作需要把 `bans`、`strikes`、`logs` 换成服务端存储。
- **密钥未加密**：localStorage 中的 key 是明文，请勿在公共设备上使用真实密钥。

## 许可

内部工具用途，未声明开源协议前请勿直接对外分发。
