import type { ApiKey, BanRecord, CallLog, Chain, Endpoint, GatewayState, Settings } from "./types";

const MIN = 60_000;
const now = Date.now();

function key(id: string, label: string, secret: string, extra: Partial<ApiKey> = {}): ApiKey {
  return {
    id,
    label,
    secret,
    enabled: true,
    consecutiveFails: 0,
    cooldownUntil: 0,
    totalCalls: 0,
    totalFails: 0,
    lastUsedAt: null,
    ...extra,
  };
}

export const DEFAULT_SETTINGS: Settings = {
  failThreshold: 2,
  baseBanMs: 60_000,
  banFactor: 2,
  maxBanMs: 6 * 60 * MIN,
  jitter: 0.15,
  retryPerNode: 0,
  keyStrategy: "round-robin",
  requestTimeoutMs: 30_000,
};

const endpoints: Endpoint[] = [
  {
    id: "ep_openai",
    name: "OpenAI 官方",
    baseUrl: "https://api.openai.com/v1",
    note: "主力生产线路，挂了 3 个 key 轮询",
    enabled: true,
    keys: [
      key("k_oai_1", "主账号 key", "sk-proj-live-8f31a9c2d47e5b60", {
        totalCalls: 1284,
        totalFails: 6,
        lastUsedAt: now - 42_000,
      }),
      key("k_oai_2", "备用账号 key", "sk-proj-live-2b77e0d19c4f8a33", {
        totalCalls: 1130,
        totalFails: 11,
        lastUsedAt: now - 96_000,
      }),
      key("k_oai_3", "团队共享 key", "sk-proj-live-51cd93ea7b08f226", {
        enabled: false,
        totalCalls: 320,
        totalFails: 27,
      }),
    ],
  },
  {
    id: "ep_deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    note: "低成本兜底，推理任务优先",
    enabled: true,
    keys: [
      key("k_ds_1", "按量 key", "sk-ds-live-77a1c0be94d2", {
        totalCalls: 642,
        totalFails: 3,
        lastUsedAt: now - 18_000,
      }),
      key("k_ds_2", "备用 key", "sk-ds-live-3c9f21ab67e5", {
        totalCalls: 401,
        totalFails: 4,
        lastUsedAt: now - 240_000,
      }),
    ],
  },
  {
    id: "ep_moonshot",
    name: "Moonshot AI",
    baseUrl: "https://api.moonshot.cn/v1",
    note: "长文本场景，单 key 线路",
    enabled: true,
    keys: [key("k_ms_1", "唯一 key", "sk-ms-live-4dd8b16fa239", { totalCalls: 208, totalFails: 33, lastUsedAt: now - 620_000 })],
  },
  {
    id: "ep_local",
    name: "本地 vLLM",
    baseUrl: "http://127.0.0.1:8000/v1",
    note: "内网自建，不计费，最后兜底",
    enabled: true,
    keys: [key("k_local_1", "内网 key", "sk-local-any-value", { totalCalls: 96, totalFails: 1, lastUsedAt: now - 300_000 })],
  },
];

const chains: Chain[] = [
  {
    id: "ch_default",
    name: "chat-default",
    desc: "线上通用对话入口，四级回退",
    enabled: true,
    nodes: [
      { id: "n_gpt4o_mini", endpointId: "ep_openai", model: "gpt-4o-mini", label: "主线路", enabled: true, timeoutMs: 20_000, simFailRate: 0.55 },
      { id: "n_ds_chat", endpointId: "ep_deepseek", model: "deepseek-chat", label: "一级回退", enabled: true, timeoutMs: 25_000, simFailRate: 0.18 },
      { id: "n_moon_8k", endpointId: "ep_moonshot", model: "moonshot-v1-8k", label: "二级回退", enabled: true, timeoutMs: 25_000, simFailRate: 0.1 },
      { id: "n_qwen_local", endpointId: "ep_local", model: "qwen2.5-72b-instruct", label: "本地兜底", enabled: true, timeoutMs: 40_000, simFailRate: 0.04 },
    ],
  },
  {
    id: "ch_fast",
    name: "chat-fast",
    desc: "低延迟短问答，两级回退",
    enabled: true,
    nodes: [
      { id: "n_gpt41nano", endpointId: "ep_openai", model: "gpt-4.1-nano", label: "极速线路", enabled: true, timeoutMs: 10_000, simFailRate: 0.2 },
      { id: "n_ds_chat_fast", endpointId: "ep_deepseek", model: "deepseek-chat", label: "回退", enabled: true, timeoutMs: 12_000, simFailRate: 0.08 },
    ],
  },
  {
    id: "ch_code",
    name: "code-review",
    desc: "代码审查专用，推理模型优先",
    enabled: true,
    nodes: [
      { id: "n_ds_reasoner", endpointId: "ep_deepseek", model: "deepseek-reasoner", label: "推理线路", enabled: true, timeoutMs: 60_000, simFailRate: 0.3 },
      { id: "n_gpt4o", endpointId: "ep_openai", model: "gpt-4o", label: "回退", enabled: true, timeoutMs: 45_000, simFailRate: 0.15 },
      { id: "n_moon_32k", endpointId: "ep_moonshot", model: "moonshot-v1-32k", label: "长文兜底", enabled: false, timeoutMs: 45_000, simFailRate: 0.1 },
    ],
  },
];

const bans: BanRecord[] = [
  {
    id: "ban_seed_1",
    nodeId: "n_moon_8k",
    model: "moonshot-v1-8k",
    endpointName: "Moonshot AI",
    level: 2,
    reason: "503 上游服务不可用",
    bannedAt: now - 4 * MIN,
    until: now + 11 * MIN,
  },
  {
    id: "ban_seed_2",
    nodeId: "n_qwen_local",
    model: "qwen2.5-72b-instruct",
    endpointName: "本地 vLLM",
    level: 1,
    reason: "请求超时（40000ms）",
    bannedAt: now - 26 * MIN,
    until: now - 22 * MIN,
  },
];

const logs: CallLog[] = [
  {
    id: "log_seed_1",
    chainId: "ch_default",
    chainName: "chat-default",
    at: now - 2 * MIN,
    ok: true,
    latencyMs: 2310,
    prompt: "帮我把这段 SQL 改写成窗口函数",
    text: "已改写为窗口函数版本，主键分组排序后取行号过滤即可。",
    attempts: [
      { nodeId: "n_gpt4o_mini", model: "gpt-4o-mini", endpointName: "OpenAI 官方", keyLabel: "主账号 key", status: "failed", statusCode: 429, error: "429 请求被限速", latencyMs: 320 },
      { nodeId: "n_ds_chat", model: "deepseek-chat", endpointName: "DeepSeek", keyLabel: "按量 key", status: "success", latencyMs: 1990 },
    ],
  },
  {
    id: "log_seed_2",
    chainId: "ch_fast",
    chainName: "chat-fast",
    at: now - 9 * MIN,
    ok: true,
    latencyMs: 860,
    prompt: "总结一下今天的会议纪要",
    text: "会议确认了三件事：接口合并、灰度比例、下周回归。",
    attempts: [
      { nodeId: "n_gpt41nano", model: "gpt-4.1-nano", endpointName: "OpenAI 官方", keyLabel: "备用账号 key", status: "success", latencyMs: 860 },
    ],
  },
  {
    id: "log_seed_3",
    chainId: "ch_default",
    chainName: "chat-default",
    at: now - 15 * MIN,
    ok: false,
    latencyMs: 41_200,
    prompt: "生成一份季度复盘大纲",
    text: "",
    attempts: [
      { nodeId: "n_gpt4o_mini", model: "gpt-4o-mini", endpointName: "OpenAI 官方", keyLabel: "主账号 key", status: "failed", statusCode: 500, error: "500 上游内部错误", latencyMs: 640 },
      { nodeId: "n_ds_chat", model: "deepseek-chat", endpointName: "DeepSeek", keyLabel: "备用 key", status: "failed", statusCode: 408, error: "请求超时（25000ms）", latencyMs: 25_010 },
      { nodeId: "n_moon_8k", model: "moonshot-v1-8k", endpointName: "Moonshot AI", keyLabel: "—", status: "skipped", latencyMs: 0, note: "封禁中" },
      { nodeId: "n_qwen_local", model: "qwen2.5-72b-instruct", endpointName: "本地 vLLM", keyLabel: "内网 key", status: "failed", statusCode: 503, error: "503 上游服务不可用", latencyMs: 15_500 },
    ],
  },
  {
    id: "log_seed_4",
    chainId: "ch_code",
    chainName: "code-review",
    at: now - 34 * MIN,
    ok: true,
    latencyMs: 12_400,
    prompt: "review 这个并发写入的 PR",
    text: "发现 2 个问题：缺少写入锁、错误分支未回滚事务。",
    attempts: [
      { nodeId: "n_ds_reasoner", model: "deepseek-reasoner", endpointName: "DeepSeek", keyLabel: "按量 key", status: "success", latencyMs: 12_400 },
    ],
  },
];

export const DEFAULT_STATE: GatewayState = {
  version: 1,
  endpoints,
  chains,
  bans,
  strikes: { n_moon_8k: 0, n_ds_reasoner: 1 },
  logs,
  settings: DEFAULT_SETTINGS,
};

/** 供「演示数据」重置使用 */
export function createDefaultState(): GatewayState {
  return JSON.parse(JSON.stringify(DEFAULT_STATE)) as GatewayState;
}
