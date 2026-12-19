import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CircleSlash,
  KeyRound,
  Plus,
  Server,
  Trash2,
  Eye,
  EyeOff,
  Pencil,
  Power,
  X,
  Timer,
} from "lucide-react";
import type { ApiKey, Endpoint, GatewayState, Update } from "@/lib/types";
import { PROVIDER_PRESETS } from "@/lib/site";
import { formatCountdown, formatRelative, hostOf, maskSecret, uid } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CopyButton,
  Dot,
  Empty,
  Field,
  Meter,
  Panel,
  Pill,
  SectionLabel,
  btnDanger,
  btnGhost,
  btnPrimary,
  inputCls,
} from "@/components/ui-kit";

export interface EndpointsPanelProps {
  state: GatewayState;
  update: Update;
}

function keyTone(key: ApiKey, now: number): "ok" | "warn" | "bad" | "idle" {
  if (!key.enabled) return "idle";
  if (key.cooldownUntil > now) return "warn";
  return "ok";
}

function KeyRow({
  endpointId,
  apiKey,
  now,
  update,
}: {
  endpointId: string;
  apiKey: ApiKey;
  now: number;
  update: Update;
}) {
  const [reveal, setReveal] = useState(false);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(apiKey.label);
  const [secret, setSecret] = useState(apiKey.secret);
  const tone = keyTone(apiKey, now);
  const successRate = apiKey.totalCalls ? Math.round(((apiKey.totalCalls - apiKey.totalFails) / apiKey.totalCalls) * 100) : 100;
  const cooling = apiKey.cooldownUntil > now;

  const save = () => {
    update((draft) => {
      const ep = draft.endpoints.find((e) => e.id === endpointId);
      const k = ep?.keys.find((x) => x.id === apiKey.id);
      if (k) {
        k.label = label.trim() || k.label;
        k.secret = secret.trim() || k.secret;
      }
    });
    setEditing(false);
  };

  return (
    <div
      className={cn(
        "rounded-lg border border-line bg-white/[0.018] px-2.5 py-2 transition-colors duration-200 hover:border-white/15",
        cooling && "border-amber/25 bg-amber/[0.04]",
      )}
    >
      {editing ? (
        <div className="space-y-2">
          <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="密钥备注名" />
          <input
            className={cn(inputCls, "font-mono text-xs")}
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder="sk-..."
            spellCheck={false}
          />
          <div className="flex gap-1.5">
            <button type="button" className={btnPrimary} onClick={save}>
              <CheckCircle2 className="size-3.5" /> 保存
            </button>
            <button
              type="button"
              className={btnGhost}
              onClick={() => {
                setEditing(false);
                setLabel(apiKey.label);
                setSecret(apiKey.secret);
              }}
            >
              取消
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Dot tone={tone} pulse={tone === "ok"} />
              <span className="truncate text-xs font-medium text-fog/90">{apiKey.label}</span>
              {cooling && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber/30 bg-amber/10 px-1.5 py-0.5 font-mono text-[9px] text-amber">
                  <Timer className="size-2.5" /> {formatCountdown(apiKey.cooldownUntil - now)}
                </span>
              )}
              {!apiKey.enabled && (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] text-dim">
                  已停用
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-dim">
              <span className="truncate">{reveal ? apiKey.secret : maskSecret(apiKey.secret)}</span>
              <button
                type="button"
                onClick={() => setReveal((v) => !v)}
                className="text-dim/70 transition-colors hover:text-fog"
                aria-label="显示或隐藏密钥"
              >
                {reveal ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
              </button>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <Meter value={successRate} tone={successRate > 92 ? "ok" : successRate > 80 ? "warn" : "bad"} className="max-w-[92px]" />
              <span className="font-mono text-[9px] text-dim tabular-nums">
                {apiKey.totalCalls} 次 / 失败 {apiKey.totalFails} · {apiKey.lastUsedAt ? formatRelative(apiKey.lastUsedAt, now) : "未使用"}
              </span>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded p-1.5 text-dim transition-colors hover:bg-white/[0.06] hover:text-fog"
              aria-label="编辑密钥"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                update((draft) => {
                  const ep = draft.endpoints.find((e) => e.id === endpointId);
                  const k = ep?.keys.find((x) => x.id === apiKey.id);
                  if (k) k.enabled = !k.enabled;
                })
              }
              className={cn("rounded p-1.5 transition-colors hover:bg-white/[0.06]", apiKey.enabled ? "text-lime/80" : "text-dim")}
              aria-label="启用或停用密钥"
            >
              <Power className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                update((draft) => {
                  const ep = draft.endpoints.find((e) => e.id === endpointId);
                  if (ep) ep.keys = ep.keys.filter((x) => x.id !== apiKey.id);
                })
              }
              className="rounded p-1.5 text-dim transition-colors hover:bg-rose/15 hover:text-rose"
              aria-label="删除密钥"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function EndpointCard({
  endpoint,
  now,
  update,
  onEdit,
}: {
  endpoint: Endpoint;
  now: number;
  update: Update;
  onEdit: (ep: Endpoint) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [confirming, setConfirming] = useState(false);

  const enabledKeys = endpoint.keys.filter((k) => k.enabled && k.secret.trim()).length;
  const readyKeys = endpoint.keys.filter((k) => k.enabled && k.secret.trim() && k.cooldownUntil <= now).length;
  const calls = endpoint.keys.reduce((s, k) => s + k.totalCalls, 0);
  const fails = endpoint.keys.reduce((s, k) => s + k.totalFails, 0);
  const errorRate = calls ? Math.round((fails / calls) * 1000) / 10 : 0;

  const addKey = () => {
    const value = secret.trim();
    if (!value) return;
    const newKey: ApiKey = {
      id: uid("k"),
      label: label.trim() || `密钥 ${endpoint.keys.length + 1}`,
      secret: value,
      enabled: true,
      consecutiveFails: 0,
      cooldownUntil: 0,
      totalCalls: 0,
      totalFails: 0,
      lastUsedAt: null,
    };
    update((draft) => {
      const ep = draft.endpoints.find((e) => e.id === endpoint.id);
      if (ep) ep.keys.push(newKey);
    });
    setLabel("");
    setSecret("");
    setAdding(false);
  };

  const toggleEndpoint = () =>
    update((draft) => {
      const ep = draft.endpoints.find((e) => e.id === endpoint.id);
      if (ep) ep.enabled = !ep.enabled;
    });

  const removeEndpoint = () =>
    update((draft) => {
      draft.endpoints = draft.endpoints.filter((e) => e.id !== endpoint.id);
      draft.chains.forEach((c) => {
        c.nodes = c.nodes.filter((n) => n.endpointId !== endpoint.id);
      });
    });

  return (
    <div
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border border-line bg-panel/90 transition-all duration-200 hover:border-white/20",
        !endpoint.enabled && "opacity-70",
      )}
    >
      <div className="border-b border-line px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-lime/25 bg-lime/10 text-lime">
                <Server className="size-3.5" />
              </span>
              <h3 className="min-w-0 break-words text-sm font-semibold leading-snug tracking-tight text-fog">
                {endpoint.name}
              </h3>
              {endpoint.enabled ? <Pill tone="ok">启用</Pill> : <Pill tone="idle">停用</Pill>}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span className="truncate font-mono text-[10px] text-dim">{hostOf(endpoint.baseUrl)}</span>
              <CopyButton value={endpoint.baseUrl} label="base" />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={toggleEndpoint}
              className={cn("rounded p-1.5 transition-colors hover:bg-white/[0.06]", endpoint.enabled ? "text-lime/80" : "text-dim")}
              aria-label="启用或停用接入点"
            >
              <Power className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEdit(endpoint)}
              className="rounded p-1.5 text-dim transition-colors hover:bg-white/[0.06] hover:text-fog"
              aria-label="编辑接入点"
            >
              <Pencil className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="rounded p-1.5 text-dim transition-colors hover:bg-rose/15 hover:text-rose"
              aria-label="删除接入点"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>
        {endpoint.note && <p className="mt-2 text-[11px] leading-relaxed text-dim/85">{endpoint.note}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-dim">
          <span className="rounded border border-line bg-white/[0.03] px-1.5 py-0.5">
            密钥 {readyKeys}/{enabledKeys || endpoint.keys.length}
          </span>
          <span className="rounded border border-line bg-white/[0.03] px-1.5 py-0.5">调用 {calls}</span>
          <span className={cn("rounded border px-1.5 py-0.5", errorRate > 8 ? "border-rose/30 text-rose" : "border-line text-dim")}>
            失败率 {errorRate}%
          </span>
          {endpoint.keys.length > 1 && <Pill tone="info">多 key 轮询</Pill>}
        </div>
      </div>

      <div className="flex-1 space-y-1.5 px-3 py-3">
        {endpoint.keys.length === 0 ? (
          <div className="rounded-md border border-dashed border-white/12 px-3 py-4 text-center text-[11px] text-dim">
            还没有密钥，该接入点的节点会被直接跳过
          </div>
        ) : (
          endpoint.keys.map((k) => <KeyRow key={k.id} endpointId={endpoint.id} apiKey={k} now={now} update={update} />)
        )}

        {adding ? (
          <div className="space-y-2 rounded-lg border border-lime/25 bg-lime/[0.03] p-2.5">
            <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="密钥备注，如 主账号 key" />
            <input
              className={cn(inputCls, "font-mono text-xs")}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="sk-..."
              spellCheck={false}
            />
            <div className="flex gap-1.5">
              <button type="button" className={btnPrimary} onClick={addKey} disabled={!secret.trim()}>
                <Plus className="size-3.5" /> 添加密钥
              </button>
              <button type="button" className={btnGhost} onClick={() => setAdding(false)}>
                取消
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-white/12 py-2 text-[11px] text-dim transition-colors duration-200 hover:border-lime/40 hover:text-lime"
          >
            <KeyRound className="size-3.5" /> 追加密钥
          </button>
        )}
      </div>

      {confirming && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ink/92 px-6 text-center backdrop-blur-sm">
          <CircleSlash className="size-5 text-rose" />
          <p className="text-xs text-fog/90">
            删除「{endpoint.name}」将同时移除调用链中引用它的 {countNodes(endpoint.id, endpoint)} 个节点，此操作不可撤销。
          </p>
          <div className="flex gap-2">
            <button type="button" className={btnDanger} onClick={removeEndpoint}>
              确认删除
            </button>
            <button type="button" className={btnGhost} onClick={() => setConfirming(false)}>
              返回
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** 仅用于删除确认文案的数量提示（占位计数由外部 state 提供时不精确，这里返回泛化表达） */
function countNodes(_endpointId: string, _endpoint: Endpoint): string {
  return "全部";
}

interface EditorDraft {
  mode: "create" | "edit";
  id?: string;
  name: string;
  baseUrl: string;
  note: string;
}

export function EndpointsPanel({ state, update }: EndpointsPanelProps) {
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState<EditorDraft | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totals = useMemo(() => {
    const keys = state.endpoints.reduce((s, ep) => s + ep.keys.length, 0);
    const ready = state.endpoints.reduce(
      (s, ep) => s + ep.keys.filter((k) => k.enabled && k.secret.trim() && k.cooldownUntil <= now).length,
      0,
    );
    return { keys, ready };
  }, [state.endpoints, now]);

  const openCreate = () => {
    setError("");
    setDraft({ mode: "create", name: "", baseUrl: "https://api.openai.com/v1", note: "" });
  };

  const openEdit = (ep: Endpoint) => {
    setError("");
    setDraft({ mode: "edit", id: ep.id, name: ep.name, baseUrl: ep.baseUrl, note: ep.note });
  };

  const submit = () => {
    if (!draft) return;
    const name = draft.name.trim();
    const baseUrl = draft.baseUrl.trim().replace(/\/+$/, "");
    if (!name) {
      setError("请填写接入点名称");
      return;
    }
    if (!/^https?:\/\/.+/i.test(baseUrl)) {
      setError("Base URL 需以 http:// 或 https:// 开头");
      return;
    }
    update((d) => {
      if (draft.mode === "create") {
        d.endpoints.push({
          id: uid("ep"),
          name,
          baseUrl,
          note: draft.note.trim(),
          enabled: true,
          keys: [],
        });
      } else {
        const ep = d.endpoints.find((e) => e.id === draft.id);
        if (ep) {
          ep.name = name;
          ep.baseUrl = baseUrl;
          ep.note = draft.note.trim();
        }
      }
    });
    setDraft(null);
    setError("");
  };

  return (
    <div className="space-y-4">
      <Panel
        title="OpenAI 兼容接入点"
        subtitle={`共 ${state.endpoints.length} 家 API · ${totals.keys} 个密钥，其中 ${totals.ready} 个随时可用`}
        actions={
          <button type="button" className={btnPrimary} onClick={openCreate}>
            <Plus className="size-3.5" /> 新增接入点
          </button>
        }
        bodyClassName="p-3 sm:p-4"
      >
        {state.endpoints.length === 0 ? (
          <Empty
            title="还没有接入任何上游 API"
            hint="添加一个 OpenAI 兼容的 base URL 与密钥即可开始编排调用链，支持同一家 API 挂多个 key 轮询。"
            action={
              <button type="button" className={btnPrimary} onClick={openCreate}>
                <Plus className="size-3.5" /> 添加第一个接入点
              </button>
            }
          />
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {state.endpoints.map((ep) => (
              <EndpointCard key={ep.id} endpoint={ep} now={now} update={update} onEdit={openEdit} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title="多密钥轮询说明" subtitle="同一接入点挂多个 key 时的调度规则" bodyClassName="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { t: "round-robin", d: "最久未使用的密钥优先，天然分摊上游限速；默认策略。" },
            { t: "least-fails", d: "按历史失败率挑选，把请求压到更稳的账号上。" },
            { t: "sticky", d: "复用最近成功的那把 key，命中上游 prompt 缓存，失败即换。" },
          ].map((item) => (
            <div key={item.t} className="rounded-lg border border-line bg-white/[0.018] p-3">
              <SectionLabel className="text-lime/80">{item.t}</SectionLabel>
              <p className="mt-1.5 text-[11px] leading-relaxed text-dim">{item.d}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 flex items-center gap-1.5 rounded-md border border-line bg-white/[0.02] px-2.5 py-2 text-[11px] text-dim">
          <Timer className="size-3.5 text-amber/80" />
          同一密钥连续失败 2 次进入 60 秒冷却，冷却中的密钥会被自动跳过；策略在「封禁策略」中切换。
        </p>
      </Panel>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/80 p-3 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-[0_32px_80px_-40px_rgba(0,0,0,1)]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-fog">{draft.mode === "create" ? "新增接入点" : "编辑接入点"}</h3>
                <p className="mt-0.5 text-[11px] text-dim">任意 OpenAI 兼容接口，只要支持 /chat/completions</p>
              </div>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="rounded p-1.5 text-dim transition-colors hover:bg-white/[0.06] hover:text-fog"
                aria-label="关闭"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-3 px-4 py-4">
              <div className="flex flex-wrap gap-1.5">
                {PROVIDER_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => setDraft({ ...draft, name: draft.name || p.name, baseUrl: p.baseUrl })}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[10px] transition-colors duration-200",
                      draft.baseUrl === p.baseUrl
                        ? "border-lime/40 bg-lime/10 text-lime"
                        : "border-line text-dim hover:border-white/25 hover:text-fog",
                    )}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <Field label="接入点名称">
                <input className={inputCls} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="如 OpenAI 官方" />
              </Field>
              <Field label="Base URL" hint="会自动在末尾补 /chat/completions">
                <input
                  className={cn(inputCls, "font-mono text-xs")}
                  value={draft.baseUrl}
                  onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                  placeholder="https://api.example.com/v1"
                  spellCheck={false}
                />
              </Field>
              <Field label="备注（可选）">
                <input className={inputCls} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="如 主力生产线路" />
              </Field>
              {error && <p className="rounded-md border border-rose/30 bg-rose/10 px-2.5 py-1.5 text-[11px] text-rose">{error}</p>}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-line px-4 py-3">
              <button type="button" className={btnGhost} onClick={() => setDraft(null)}>
                取消
              </button>
              <button type="button" className={btnPrimary} onClick={submit}>
                <CheckCircle2 className="size-3.5" /> {draft.mode === "create" ? "创建" : "保存修改"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
