// 轻量状态仓库：localStorage 持久化 + useSyncExternalStore 订阅
// 共享 API（所有页面组件统一使用）：
//   const { state, update, resetDemo, clearRuntime } = useGateway();
//   update((draft) => { draft.chains.push(...) })  // draft 为深拷贝，可直接改
import { useSyncExternalStore } from "react";
import { createDefaultState, DEFAULT_SETTINGS } from "./defaults";
import type { GatewayState } from "./types";

const STORAGE_KEY = "relaydeck.state.v1";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function isState(value: unknown): value is GatewayState {
  const v = value as GatewayState | null;
  return !!v && Array.isArray(v.endpoints) && Array.isArray(v.chains) && Array.isArray(v.logs) && !!v.settings;
}

function load(): GatewayState {
  if (typeof window === "undefined") return createDefaultState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isState(parsed)) {
        return { ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings }, strikes: parsed.strikes ?? {} };
      }
    }
  } catch {
    // 损坏数据直接回落到演示配置
  }
  return createDefaultState();
}

let state: GatewayState = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 存储不可用时仅内存生效
  }
}

export function getState(): GatewayState {
  return state;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit() {
  listeners.forEach((fn) => fn());
}

function commit(next: GatewayState) {
  state = next;
  persist();
  emit();
}

export function mutate(mutator: (draft: GatewayState) => void): GatewayState {
  const draft = clone(state);
  mutator(draft);
  commit(draft);
  return draft;
}

/** 只清运行时数据（封禁、日志、密钥统计、失败计数），保留配置 */
export function clearRuntime() {
  mutate((draft) => {
    draft.bans = [];
    draft.logs = [];
    draft.strikes = {};
    draft.endpoints.forEach((ep) =>
      ep.keys.forEach((k) => {
        k.consecutiveFails = 0;
        k.cooldownUntil = 0;
        k.totalCalls = 0;
        k.totalFails = 0;
        k.lastUsedAt = null;
      }),
    );
  });
}

/** 恢复整套演示配置 */
export function resetDemo() {
  commit(createDefaultState());
}

export function importState(json: string): { ok: boolean; message: string } {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isState(parsed)) return { ok: false, message: "格式不匹配：缺少 endpoints / chains / settings" };
    commit({
      ...parsed,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
      strikes: parsed.strikes ?? {},
      logs: parsed.logs ?? [],
      bans: parsed.bans ?? [],
    });
    return { ok: true, message: "配置已导入" };
  } catch (err) {
    return { ok: false, message: `JSON 解析失败：${err instanceof Error ? err.message : "未知错误"}` };
  }
}

export function useGateway() {
  const snapshot = useSyncExternalStore(subscribe, getState, getState);
  return { state: snapshot, update: mutate, resetDemo, clearRuntime, importState };
}
