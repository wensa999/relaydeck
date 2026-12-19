// 路由引擎：多 key 轮询 → 节点失败自动切换下一个模型 → 指数级递增封禁 → 封禁节点直接跳过
// 设计为纯函数式核心（不依赖 React），可直接被 node / edge function 复用。
import type {
  ApiKey,
  Attempt,
  BanRecord,
  CallLog,
  Chain,
  ChainNode,
  Endpoint,
  GatewayState,
  KeyPatch,
  RunResult,
  Settings,
} from "./types";
import { clamp, formatDuration, uid } from "./format";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** 密钥连续失败 2 次后进入 60s 冷却 */
const KEY_COOLDOWN_MS = 60_000;
const KEY_FAIL_LIMIT = 2;
/** 同一节点两次封禁间隔小于该值时，封禁等级 +1（指数递增） */
const LEVEL_DECAY_MS = 30 * 60_000;

export interface RunInput {
  chain: Chain;
  endpoints: Endpoint[];
  settings: Settings;
  bans: BanRecord[];
  strikes: Record<string, number>;
  prompt: string;
  simulate: boolean;
  onAttempt?: (attempt: Attempt) => void;
}

/** 多 key 选择：优先可用 key，按策略轮询 / 最少失败 / 粘滞 */
export function pickKey(endpoint: Endpoint, strategy: Settings["keyStrategy"], now = Date.now()): ApiKey | null {
  const usable = endpoint.keys.filter((k) => k.enabled && k.secret.trim().length > 0);
  if (usable.length === 0) return null;
  const ready = usable.filter((k) => (k.cooldownUntil || 0) <= now);
  const pool = ready.length > 0 ? ready : usable.slice();
  if (ready.length === 0) {
    // 全部冷却中：退回到最早解冻的那个（与 LiteLLM 行为一致，避免整条线路空转）
    return pool.sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0]!;
  }
  if (strategy === "least-fails") {
    return pool.sort((a, b) => a.totalFails / Math.max(1, a.totalCalls) - b.totalFails / Math.max(1, b.totalCalls))[0]!;
  }
  if (strategy === "sticky") {
    // 粘滞：优先复用最近一次成功的 key（利于上游 prompt 缓存），失败后自然落到下一个
    return pool.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))[0]!;
  }
  // round-robin：最久未使用的 key 优先
  return pool.sort((a, b) => (a.lastUsedAt ?? 0) - (b.lastUsedAt ?? 0))[0]!;
}

/** 封禁时长 = base * factor^(level-1)，带抖动，封顶 maxBanMs */
export function computeBan(prev: BanRecord | undefined, settings: Settings, now: number, chain: { node: ChainNode; endpointName: string; reason: string }): BanRecord {
  const decayed = !prev || now - prev.until > LEVEL_DECAY_MS;
  const level = decayed ? 1 : prev.level + 1;
  const raw = settings.baseBanMs * Math.pow(settings.banFactor, level - 1);
  const jittered = raw * (1 + (Math.random() * 2 - 1) * settings.jitter);
  const duration = Math.min(settings.maxBanMs, Math.max(1_000, Math.round(jittered)));
  return {
    id: uid("ban"),
    nodeId: chain.node.id,
    model: chain.node.model,
    endpointName: chain.endpointName,
    level,
    reason: chain.reason,
    bannedAt: now,
    until: now + duration,
  };
}

export function banDurationForLevel(level: number, settings: Settings): number {
  return Math.min(settings.maxBanMs, settings.baseBanMs * Math.pow(settings.banFactor, Math.max(1, level) - 1));
}

type CallOutcome =
  | { ok: true; text: string; latencyMs: number }
  | { ok: false; error: string; statusCode?: number; latencyMs: number };

const SIM_ERRORS: { code: number; message: string }[] = [
  { code: 429, message: "429 请求被上游限速（Too Many Requests）" },
  { code: 503, message: "503 上游服务不可用（Service Unavailable）" },
  { code: 500, message: "500 上游内部错误（Internal Error）" },
  { code: 408, message: "408 上游响应超时（Request Timeout）" },
  { code: 401, message: "401 密钥无效或已过期（Unauthorized）" },
];

async function callSimulated(node: ChainNode, endpoint: Endpoint, prompt: string, timeoutMs: number): Promise<CallOutcome> {
  const latency = Math.round(220 + Math.random() * 780);
  await sleep(Math.min(latency, timeoutMs));
  if (Math.random() < clamp(node.simFailRate, 0, 1)) {
    const err = SIM_ERRORS[Math.floor(Math.random() * SIM_ERRORS.length)]!;
    return { ok: false, statusCode: err.code, error: `${err.message}（演示）`, latencyMs: latency };
  }
  const echo = prompt.trim().slice(0, 42) || "（空指令）";
  return {
    ok: true,
    text: `【${node.model} · ${endpoint.name}】演示响应：已收到「${echo}」。本节点为调用链第 ${node.label || "节点"}，若上游失败会自动切到下一个模型。`,
    latencyMs: latency,
  };
}

async function callUpstream(endpoint: Endpoint, node: ChainNode, key: ApiKey, prompt: string, timeoutMs: number): Promise<CallOutcome> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(`${endpoint.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key.secret}`,
      },
      body: JSON.stringify({
        model: node.model,
        messages: [{ role: "user", content: prompt }],
        stream: false,
      }),
      signal: ctrl.signal,
    });
    const latencyMs = Date.now() - t0;
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, statusCode: res.status, error: `${res.status} ${body.slice(0, 160) || res.statusText}`, latencyMs };
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content ?? "";
    if (!text) return { ok: false, error: "上游返回空内容", latencyMs };
    return { ok: true, text, latencyMs };
  } catch (err) {
    const latencyMs = Date.now() - t0;
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `请求超时（${timeoutMs}ms）`
          : err.message
        : "网络异常";
    return { ok: false, error: message, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

export async function runChain(input: RunInput): Promise<RunResult> {
  const { chain, endpoints, settings, prompt, simulate, onAttempt } = input;
  const began = Date.now();
  const attempts: Attempt[] = [];
  const keyPatches = new Map<string, KeyPatch>();
  const newBans: BanRecord[] = [];
  const bans = input.bans.slice();
  const strikes = { ...input.strikes };

  const nodes = chain.nodes.filter((n) => n.enabled);
  if (nodes.length === 0) {
    return { ok: false, text: "", error: "调用链为空，请先添加节点", latencyMs: 0, attempts, keyPatch: [], newBans, strikes };
  }

  const bumpKey = (endpointId: string, key: ApiKey, ok: boolean) => {
    const mapKey = `${endpointId}:${key.id}`;
    const prev: KeyPatch =
      keyPatches.get(mapKey) ?? {
        endpointId,
        keyId: key.id,
        consecutiveFails: key.consecutiveFails || 0,
        cooldownUntil: key.cooldownUntil || 0,
        totalCalls: key.totalCalls || 0,
        totalFails: key.totalFails || 0,
        lastUsedAt: key.lastUsedAt,
      };
    prev.totalCalls += 1;
    prev.lastUsedAt = Date.now();
    if (ok) {
      prev.consecutiveFails = 0;
      prev.cooldownUntil = 0;
    } else {
      prev.totalFails += 1;
      prev.consecutiveFails += 1;
      if (prev.consecutiveFails >= KEY_FAIL_LIMIT) prev.cooldownUntil = Date.now() + KEY_COOLDOWN_MS;
    }
    keyPatches.set(mapKey, prev);
  };

  const pushAttempt = (attempt: Attempt) => {
    attempts.push(attempt);
    onAttempt?.(attempt);
  };

  let chainError = "所有节点均未成功";
  for (const node of nodes) {
    const endpoint = endpoints.find((e) => e.id === node.endpointId);
    const endpointName = endpoint?.name ?? "已删除的接入点";

    const activeBan = bans.find((b) => b.nodeId === node.id && b.until > Date.now());
    if (activeBan) {
      pushAttempt({
        nodeId: node.id,
        model: node.model,
        endpointName,
        keyLabel: "—",
        status: "skipped",
        latencyMs: 0,
        note: `封禁中 · 剩余 ${formatDuration(activeBan.until - Date.now())}`,
      });
      continue;
    }

    if (!endpoint || !endpoint.enabled) {
      pushAttempt({
        nodeId: node.id,
        model: node.model,
        endpointName,
        keyLabel: "—",
        status: "skipped",
        latencyMs: 0,
        note: endpoint ? "接入点已停用" : "接入点已删除",
      });
      continue;
    }

    const tries = Math.max(1, settings.retryPerNode + 1);
    let lastError = "未知错误";
    let lastCode: number | undefined;

    for (let i = 0; i < tries; i++) {
      const key = pickKey(endpoint, settings.keyStrategy);
      if (!key) {
        lastError = "接入点没有可用密钥";
        break;
      }
      const timeout = node.timeoutMs || settings.requestTimeoutMs;
      const outcome = simulate
        ? await callSimulated(node, endpoint, prompt, timeout)
        : await callUpstream(endpoint, node, key, prompt, timeout);
      bumpKey(endpoint.id, key, outcome.ok);

      if (outcome.ok) {
        pushAttempt({
          nodeId: node.id,
          model: node.model,
          endpointName,
          keyLabel: key.label,
          status: "success",
          latencyMs: outcome.latencyMs,
        });
        strikes[node.id] = 0;
        return {
          ok: true,
          text: outcome.text,
          latencyMs: Date.now() - began,
          attempts,
          keyPatch: [...keyPatches.values()],
          newBans,
          strikes,
        };
      }

      lastError = outcome.error;
      lastCode = outcome.statusCode;
      pushAttempt({
        nodeId: node.id,
        model: node.model,
        endpointName,
        keyLabel: key.label,
        status: "failed",
        statusCode: outcome.statusCode,
        error: outcome.error,
        latencyMs: outcome.latencyMs,
        note: i + 1 < tries ? "同节点换 key 重试" : undefined,
      });
    }

    // 节点失败计数 → 达到阈值封禁，并切换下一个模型
    const nextStrikes = (strikes[node.id] ?? 0) + 1;
    if (nextStrikes >= Math.max(1, settings.failThreshold)) {
      strikes[node.id] = 0;
      const prevBan = bans
        .filter((b) => b.nodeId === node.id)
        .sort((a, b) => b.until - a.until)[0];
      const ban = computeBan(prevBan, settings, Date.now(), { node, endpointName, reason: lastError + (lastCode ? ` · ${lastCode}` : "") });
      bans.push(ban);
      newBans.push(ban);
    } else {
      strikes[node.id] = nextStrikes;
    }
    chainError = lastError;
  }

  return {
    ok: false,
    text: "",
    error: `调用链全部节点失败：${chainError}`,
    latencyMs: Date.now() - began,
    attempts,
    keyPatch: [...keyPatches.values()],
    newBans,
    strikes,
  };
}

/** 把一次运行结果写回状态（密钥统计、封禁、日志、失败计数） */
export function applyRunResult(state: GatewayState, chain: Chain, prompt: string, result: RunResult): CallLog {
  for (const patch of result.keyPatch) {
    const endpoint = state.endpoints.find((e) => e.id === patch.endpointId);
    const key = endpoint?.keys.find((k) => k.id === patch.keyId);
    if (!key) continue;
    key.consecutiveFails = patch.consecutiveFails;
    key.cooldownUntil = patch.cooldownUntil;
    key.totalCalls = patch.totalCalls;
    key.totalFails = patch.totalFails;
    key.lastUsedAt = patch.lastUsedAt;
  }
  for (const ban of result.newBans) {
    state.bans = state.bans.filter((b) => b.nodeId !== ban.nodeId);
    state.bans.push(ban);
  }
  state.bans = state.bans.slice(-60);
  state.strikes = result.strikes;
  const log: CallLog = {
    id: uid("log"),
    chainId: chain.id,
    chainName: chain.name,
    at: Date.now(),
    ok: result.ok,
    latencyMs: result.latencyMs,
    attempts: result.attempts,
    text: result.text,
    prompt,
  };
  state.logs = [log, ...state.logs].slice(0, 40);
  return log;
}
