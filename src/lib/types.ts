// RelayDeck 核心数据模型（纯 TypeScript，无框架依赖，便于迁移/被其他 agent 复用）

/** 上游 OpenAI 兼容接入点（同一家 API 可挂多个 key） */
export interface ApiKey {
  id: string;
  label: string;
  secret: string;
  enabled: boolean;
  /** 运行时统计：连续失败次数（达到 2 次进入密钥冷却） */
  consecutiveFails: number;
  /** 密钥冷却截止时间戳（ms），0 表示可用 */
  cooldownUntil: number;
  totalCalls: number;
  totalFails: number;
  lastUsedAt: number | null;
}

export interface Endpoint {
  id: string;
  name: string;
  /** OpenAI 兼容 base url，例如 https://api.openai.com/v1 */
  baseUrl: string;
  note: string;
  enabled: boolean;
  keys: ApiKey[];
}

/** 调用链节点 = 接入点 + 具体模型 */
export interface ChainNode {
  id: string;
  endpointId: string;
  model: string;
  label: string;
  enabled: boolean;
  timeoutMs: number;
  /** 演示模式下的模拟失败概率 0~1（真实调用时忽略） */
  simFailRate: number;
}

export interface Chain {
  id: string;
  name: string;
  desc: string;
  enabled: boolean;
  nodes: ChainNode[];
}

/** 封禁记录：失败次数越多，等级越高，封禁时长指数增长 */
export interface BanRecord {
  id: string;
  nodeId: string;
  model: string;
  endpointName: string;
  level: number;
  reason: string;
  bannedAt: number;
  until: number;
}

export type AttemptStatus = "success" | "failed" | "skipped";

export interface Attempt {
  nodeId: string;
  model: string;
  endpointName: string;
  keyLabel: string;
  status: AttemptStatus;
  statusCode?: number;
  error?: string;
  latencyMs: number;
  note?: string;
}

export interface CallLog {
  id: string;
  chainId: string;
  chainName: string;
  at: number;
  ok: boolean;
  latencyMs: number;
  attempts: Attempt[];
  text: string;
  prompt: string;
}

export type KeyStrategy = "round-robin" | "least-fails" | "sticky";

export interface Settings {
  /** 连续失败几次触发封禁 */
  failThreshold: number;
  /** 一级封禁时长 */
  baseBanMs: number;
  /** 封禁时长递增倍数 */
  banFactor: number;
  /** 封禁时长上限 */
  maxBanMs: number;
  /** 时长抖动比例，避免同时解封打爆上游 */
  jitter: number;
  /** 同一节点重试次数（0 = 失败即切换下一个模型） */
  retryPerNode: number;
  keyStrategy: KeyStrategy;
  requestTimeoutMs: number;
}

export interface GatewayState {
  version: number;
  endpoints: Endpoint[];
  chains: Chain[];
  bans: BanRecord[];
  strikes: Record<string, number>;
  logs: CallLog[];
  settings: Settings;
}

/** store.mutate 的类型别名：直接修改深拷贝草稿 */
export type Mutator = (draft: GatewayState) => void;
export type Update = (mutator: Mutator) => void;

export interface KeyPatch {
  endpointId: string;
  keyId: string;
  consecutiveFails: number;
  cooldownUntil: number;
  totalCalls: number;
  totalFails: number;
  lastUsedAt: number | null;
}

export interface RunResult {
  ok: boolean;
  text: string;
  error?: string;
  latencyMs: number;
  attempts: Attempt[];
  keyPatch: KeyPatch[];
  newBans: BanRecord[];
  strikes: Record<string, number>;
}
