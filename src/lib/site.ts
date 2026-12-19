// 共享契约：品牌、导航、Provider 预设、Tab 类型
// 所有页面组件从这里 import，不要各自复制常量。

export const BRAND = {
  name: "RelayDeck",
  cn: "轻量多模型网关",
  tagline: "一条调用链，自动跳过坏节点",
  version: "1.0.0",
};

export type TabKey = "overview" | "endpoints" | "chains" | "bans" | "console" | "handoff";

export interface TabMeta {
  key: TabKey;
  label: string;
  hint: string;
  /** lucide 图标名，由 AppShell 映射 */
  icon: "gauge" | "server" | "links" | "shield" | "terminal" | "package";
}

export const TABS: TabMeta[] = [
  { key: "overview", label: "总览", hint: "链路健康与实时事件", icon: "gauge" },
  { key: "endpoints", label: "接入点", hint: "OpenAI 兼容 API 与多密钥", icon: "server" },
  { key: "chains", label: "调用链", hint: "模型顺序与回退编排", icon: "links" },
  { key: "bans", label: "封禁策略", hint: "阶梯封禁与失败计数", icon: "shield" },
  { key: "console", label: "调试台", hint: "跑一次真实回退演练", icon: "terminal" },
  { key: "handoff", label: "部署交付", hint: "导出配置与接入代码", icon: "package" },
];

export const TAB_KEYS: TabKey[] = TABS.map((t) => t.key);

/** 常见 OpenAI 兼容服务预设，接入页可直接一键填充 */
export const PROVIDER_PRESETS: { name: string; baseUrl: string; models: string[] }[] = [
  { name: "OpenAI", baseUrl: "https://api.openai.com/v1", models: ["gpt-4o", "gpt-4o-mini", "gpt-4.1", "gpt-4.1-nano", "o3-mini"] },
  { name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", models: ["deepseek-chat", "deepseek-reasoner"] },
  { name: "Moonshot", baseUrl: "https://api.moonshot.cn/v1", models: ["moonshot-v1-8k", "moonshot-v1-32k", "moonshot-v1-128k"] },
  { name: "通义千问", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", models: ["qwen-plus", "qwen-max", "qwen2.5-72b-instruct"] },
  { name: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", models: ["glm-4-plus", "glm-4-air", "glm-4-flash"] },
  { name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", models: ["openai/gpt-4o", "anthropic/claude-3.7-sonnet", "google/gemini-2.0-flash"] },
  { name: "本地 vLLM / Ollama", baseUrl: "http://127.0.0.1:8000/v1", models: ["qwen2.5-72b-instruct", "llama3.1-70b", "mixtral-8x22b"] },
];

/** 顶部状态栏用到的统计口径 */
export interface ShellStats {
  activeBans: number;
  chains: number;
  endpoints: number;
  keys: number;
  calls: number;
}
