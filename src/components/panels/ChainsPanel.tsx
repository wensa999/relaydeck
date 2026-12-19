import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  GripVertical,
  Layers,
  Plus,
  Save,
  Trash2,
  Workflow,
  Zap,
} from "lucide-react";
import type { Chain, ChainNode, Endpoint, GatewayState, Update } from "@/lib/types";
import { uid } from "@/lib/format";
import { PROVIDER_PRESETS } from "@/lib/site";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import {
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

export interface ChainsPanelProps {
  state: GatewayState;
  update: Update;
}

const TIMEOUT_OPTIONS = [8_000, 10_000, 15_000, 20_000, 30_000, 45_000, 60_000];

function modelsForEndpoint(endpoint: Endpoint | undefined): string[] {
  if (!endpoint) return [];
  const preset = PROVIDER_PRESETS.find((p) => p.baseUrl.replace(/\/+$/, "") === endpoint.baseUrl.replace(/\/+$/, ""));
  const fromChains: string[] = [];
  return Array.from(new Set([...(preset?.models ?? []), ...fromChains]));
}

function nodeTone(activeBan: boolean, enrolled: boolean): "bad" | "ok" | "idle" {
  if (!enrolled) return "idle";
  return activeBan ? "bad" : "ok";
}

export function ChainsPanel({ state, update }: ChainsPanelProps) {
  const now = useNow(1000);
  const [selectedId, setSelectedId] = useState<string>(state.chains[0]?.id ?? "");
  const [dragId, setDragId] = useState<string | null>(null);
  const [editingNode, setEditingNode] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ endpointId: string; model: string; label: string; timeoutMs: number }>({
    endpointId: state.endpoints[0]?.id ?? "",
    model: "",
    label: "",
    timeoutMs: 20_000,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const chain: Chain | undefined = state.chains.find((c) => c.id === selectedId) ?? state.chains[0];

  const endpointMap = useMemo(() => {
    const map = new Map<string, Endpoint>();
    state.endpoints.forEach((ep) => map.set(ep.id, ep));
    return map;
  }, [state.endpoints]);

  const activeBanMap = useMemo(() => {
    const map = new Map<string, number>();
    state.bans.forEach((b) => {
      if (b.until > now) map.set(b.nodeId, b.until);
    });
    return map;
  }, [state.bans, now]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2200);
  };

  const patchChain = (id: string, patch: Partial<Chain>) => {
    update((d) => {
      const target = d.chains.find((c) => c.id === id);
      if (target) Object.assign(target, patch);
    });
  };

  const patchNode = (chainId: string, nodeId: string, patch: Partial<ChainNode>) => {
    update((d) => {
      const target = d.chains.find((c) => c.id === chainId);
      const node = target?.nodes.find((n) => n.id === nodeId);
      if (node) Object.assign(node, patch);
    });
  };

  const addChain = () => {
    const id = uid("ch");
    update((d) => {
      d.chains.push({
        id,
        name: `chain-${d.chains.length + 1}`,
        desc: "新建调用链，按顺序添加模型节点",
        enabled: true,
        nodes: [],
      });
    });
    setSelectedId(id);
    flash("已新建调用链");
  };

  const removeChain = (id: string) => {
    update((d) => {
      d.chains = d.chains.filter((c) => c.id !== id);
    });
    setSelectedId("");
    flash("调用链已删除");
  };

  const moveNode = (chainId: string, from: number, to: number) => {
    if (to < 0) return;
    update((d) => {
      const target = d.chains.find((c) => c.id === chainId);
      if (!target) return;
      if (from < 0 || from >= target.nodes.length) return;
      const clampedTo = Math.min(Math.max(to, 0), target.nodes.length - 1);
      const [moved] = target.nodes.splice(from, 1);
      if (moved) target.nodes.splice(clampedTo, 0, moved);
    });
  };

  const addNode = () => {
    if (!chain) return;
    const model = draft.model.trim();
    const endpoint = endpointMap.get(draft.endpointId);
    if (!endpoint) {
      flash("请先选择接入点");
      return;
    }
    if (!model) {
      flash("请填写模型 ID");
      return;
    }
    const node: ChainNode = {
      id: uid("n"),
      endpointId: endpoint.id,
      model,
      label: draft.label.trim() || `第 ${chain.nodes.length + 1} 跳`,
      enabled: true,
      timeoutMs: draft.timeoutMs,
      simFailRate: Math.min(0.85, 0.12 + chain.nodes.length * 0.08),
    };
    update((d) => {
      const target = d.chains.find((c) => c.id === chain.id);
      target?.nodes.push(node);
    });
    setDraft((prev) => ({ ...prev, model: "", label: "" }));
    flash(`已把 ${model} 追加到调用链末尾`);
  };

  const handleDrop = (targetIndex: number) => {
    if (!chain || !dragId) return;
    const from = chain.nodes.findIndex((n) => n.id === dragId);
    if (from >= 0 && from !== targetIndex) moveNode(chain.id, from, targetIndex);
    setDragId(null);
  };

  const chainStats = (c: Chain) => {
    const enrolled = c.nodes.filter((n) => n.enabled).length;
    const banned = c.nodes.filter((n) => n.enabled && activeBanMap.has(n.id)).length;
    const healthy = Math.max(0, enrolled - banned);
    return { enrolled, banned, healthy, total: c.nodes.length };
  };

  const suggestModels = modelsForEndpoint(endpointMap.get(draft.endpointId));

  return (
    <div className="space-y-4">
      <Panel
        title="调用链"
        subtitle="按顺序自上而下回退：第 1 跳失败自动切第 2 跳，封禁节点直接跳过"
        actions={
          <>
            {notice && <span className="hidden font-mono text-[10px] text-lime sm:inline">{notice}</span>}
            <button type="button" className={btnPrimary} onClick={addChain}>
              <Plus className="size-3.5" />
              新建调用链
            </button>
          </>
        }
        bodyClassName="p-3"
      >
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {state.chains.map((c) => {
            const s = chainStats(c);
            const isActive = chain?.id === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedId(c.id)}
                className={cn(
                  "group relative overflow-hidden rounded-lg border px-3 py-2.5 text-left transition-all duration-200",
                  isActive
                    ? "border-lime/45 bg-lime/[0.07] shadow-[0_0_0_1px_rgba(201,242,77,0.12)]"
                    : "border-line bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.04]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("truncate font-mono text-xs", isActive ? "text-lime" : "text-fog/90")}>{c.name}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {s.banned > 0 && (
                      <span className="rounded border border-rose/30 bg-rose/10 px-1 font-mono text-[9px] text-rose">
                        -{s.banned}
                      </span>
                    )}
                    <Dot tone={c.enabled ? (s.healthy > 0 ? "ok" : "warn") : "idle"} pulse={isActive} />
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-dim">
                  <span className="font-mono">{s.total} 节点</span>
                  <span className="text-white/15">/</span>
                  <span className="font-mono">{s.healthy} 可用</span>
                </div>
                <Meter
                  value={s.total === 0 ? 0 : (s.healthy / s.total) * 100}
                  tone={s.healthy === 0 ? "bad" : s.banned > 0 ? "warn" : "ok"}
                  className="mt-2"
                />
              </button>
            );
          })}
          {state.chains.length === 0 && (
            <div className="col-span-full rounded-lg border border-dashed border-white/15 px-4 py-6 text-center text-xs text-dim">
              还没有调用链，点击右上角新建一条
            </div>
          )}
        </div>
      </Panel>

      {!chain ? (
        <Panel bodyClassName="p-0">
          <Empty
            title="尚未选中调用链"
            hint="每条调用链就是一串「模型 → 模型 → 模型」的回退顺序，失败自动往下一跳。"
            action={
              <button type="button" className={cn(btnGhost, "mt-2")} onClick={addChain}>
                <Plus className="size-3.5" />
                新建第一条调用链
              </button>
            }
          />
        </Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            <Panel
              title="模型顺序"
              subtitle="拖拽卡片可重排；回退顺序即从上到下的排列顺序"
              actions={
                <Pill tone={chain.enabled ? "ok" : "idle"}>
                  <Dot tone={chain.enabled ? "ok" : "idle"} />
                  {chain.enabled ? "已启用" : "已停用"}
                </Pill>
              }
              bodyClassName="p-3"
            >
              <ol
                className="space-y-2"
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (chain.nodes.length > 0) handleDrop(chain.nodes.length - 1);
                }}
              >
                {chain.nodes.map((node, index) => {
                  const endpoint = endpointMap.get(node.endpointId);
                  const banUntil = activeBanMap.get(node.id);
                  const isBanned = !!banUntil;
                  const tone = nodeTone(isBanned, node.enabled);
                  const expanded = editingNode === node.id;
                  return (
                    <li key={node.id}>
                      <div
                        draggable
                        onDragStart={(e) => {
                          setDragId(node.id);
                          e.dataTransfer.setData("text/plain", node.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const id = e.dataTransfer.getData("text/plain") || dragId;
                          if (!id) return;
                          const from = chain.nodes.findIndex((n) => n.id === id);
                          if (from >= 0 && from !== index) moveNode(chain.id, from, index);
                          setDragId(null);
                        }}
                        onDragEnd={() => setDragId(null)}
                        className={cn(
                          "group relative rounded-lg border bg-panel/95 transition-all duration-200",
                          dragId === node.id ? "opacity-40" : "opacity-100",
                          isBanned
                            ? "border-rose/35"
                            : node.enabled
                              ? "border-line hover:border-white/20"
                              : "border-line/60 bg-white/[0.015]",
                        )}
                      >
                        <div className="flex items-center gap-2.5 px-3 py-2.5">
                          <GripVertical className="size-4 shrink-0 cursor-grab text-dim/60 group-hover:text-dim active:cursor-grabbing" />
                          <span className="flex size-6 shrink-0 items-center justify-center rounded border border-line bg-white/[0.04] font-mono text-[10px] text-dim">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={cn(
                                  "truncate font-mono text-xs font-medium",
                                  node.enabled ? "text-fog" : "text-dim line-through",
                                )}
                              >
                                {node.model}
                              </span>
                              {isBanned && (
                                <span className="flex shrink-0 items-center gap-1 rounded border border-rose/30 bg-rose/10 px-1 py-0.5 text-[9px] text-rose">
                                  <Ban className="size-2.5" />
                                  封禁中
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-dim">
                              <span className="truncate">{endpoint?.name ?? "接入点已删除"}</span>
                              <span className="text-white/15">·</span>
                              <span className="font-mono">{node.label || `第 ${index + 1} 跳`}</span>
                              <span className="text-white/15">·</span>
                              <span className="font-mono">{(node.timeoutMs / 1000).toFixed(0)}s</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <IconBtn
                              title="上移"
                              onClick={() => moveNode(chain.id, index, index - 1)}
                              disabled={index === 0}
                            >
                              <ArrowUp className="size-3.5" />
                            </IconBtn>
                            <IconBtn
                              title="下移"
                              onClick={() => moveNode(chain.id, index, index + 1)}
                              disabled={index === chain.nodes.length - 1}
                            >
                              <ArrowDown className="size-3.5" />
                            </IconBtn>
                            <button
                              type="button"
                              onClick={() =>
                                patchNode(chain.id, node.id, { enabled: !node.enabled })
                              }
                              className={cn(
                                "rounded border px-1.5 py-1 font-mono text-[9px] transition-colors duration-200",
                                node.enabled
                                  ? "border-lime/30 bg-lime/10 text-lime hover:bg-lime/20"
                                  : "border-line bg-white/[0.03] text-dim hover:text-fog",
                              )}
                            >
                              {node.enabled ? "ON" : "OFF"}
                            </button>
                            <IconBtn
                              title="编辑节点"
                              onClick={() => setEditingNode(expanded ? null : node.id)}
                              active={expanded}
                            >
                              <Zap className="size-3.5" />
                            </IconBtn>
                            <IconBtn
                              title="移除此节点"
                              danger
                              onClick={() => {
                                update((d) => {
                                  const target = d.chains.find((c) => c.id === chain.id);
                                  if (target) target.nodes = target.nodes.filter((n) => n.id !== node.id);
                                  d.bans = d.bans.filter((b) => b.nodeId !== node.id);
                                });
                                flash("节点已移除");
                              }}
                            >
                              <Trash2 className="size-3.5" />
                            </IconBtn>
                          </div>
                        </div>

                        {isBanned && (
                          <div className="flex items-center gap-1.5 border-t border-rose/20 bg-rose/[0.06] px-3 py-1.5 text-[10px] text-rose/90">
                            <Ban className="size-3" />
                            调用时直接跳过，剩余 {Math.max(0, Math.ceil((banUntil - now) / 1000))} 秒解封
                          </div>
                        )}

                        {expanded && (
                          <div className="grid gap-2.5 border-t border-line bg-ink/40 px-3 py-3 sm:grid-cols-3">
                            <Field label="展示标签">
                              <input
                                className={inputCls}
                                value={node.label}
                                onChange={(e) => patchNode(chain.id, node.id, { label: e.target.value })}
                                placeholder="例如：主线路 / 一级回退"
                              />
                            </Field>
                            <Field label="超时时间">
                              <select
                                className={inputCls}
                                value={String(node.timeoutMs)}
                                onChange={(e) =>
                                  patchNode(chain.id, node.id, { timeoutMs: Number(e.target.value) })
                                }
                              >
                                {Array.from(new Set([...TIMEOUT_OPTIONS, node.timeoutMs]))
                                  .sort((a, b) => a - b)
                                  .map((t) => (
                                    <option key={t} value={t} className="bg-panel text-fog">
                                      {(t / 1000).toFixed(0)} 秒
                                    </option>
                                  ))}
                              </select>
                            </Field>
                            <Field label={`演示失败概率 ${Math.round(node.simFailRate * 100)}%`}>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={Math.round(node.simFailRate * 100)}
                                onChange={(e) =>
                                  patchNode(chain.id, node.id, { simFailRate: Number(e.target.value) / 100 })
                                }
                                className="mt-2 w-full accent-lime"
                              />
                            </Field>
                          </div>
                        )}
                      </div>

                      {index < chain.nodes.length - 1 && (
                        <div className="flex items-center gap-2 py-1 pl-[42px] text-[9px] font-mono uppercase tracking-[0.16em] text-dim/70">
                          <span className="h-3 w-px bg-white/15" />
                          失败回退
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>

              {chain.nodes.length === 0 && (
                <Empty title="这条链还没有节点" hint="在下方添加第一个模型，之后可以继续追加回退节点。" />
              )}
            </Panel>

            <Panel title="追加节点" subtitle="同一家 API 可以多次加入，密钥会按策略自动轮询" bodyClassName="p-3">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.1fr_1fr_auto]">
                <Field label="接入点">
                  <select
                    className={inputCls}
                    value={draft.endpointId}
                    onChange={(e) => setDraft((p) => ({ ...p, endpointId: e.target.value }))}
                  >
                    {state.endpoints.map((ep) => (
                      <option key={ep.id} value={ep.id} className="bg-panel text-fog">
                        {ep.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="模型 ID">
                  <input
                    className={inputCls}
                    list="chain-model-suggestions"
                    value={draft.model}
                    onChange={(e) => setDraft((p) => ({ ...p, model: e.target.value }))}
                    placeholder="gpt-4o-mini"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addNode();
                    }}
                  />
                  <datalist id="chain-model-suggestions">
                    {suggestModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Field>
                <Field label="超时">
                  <select
                    className={inputCls}
                    value={String(draft.timeoutMs)}
                    onChange={(e) => setDraft((p) => ({ ...p, timeoutMs: Number(e.target.value) }))}
                  >
                    {TIMEOUT_OPTIONS.map((t) => (
                      <option key={t} value={t} className="bg-panel text-fog">
                        {(t / 1000).toFixed(0)} 秒
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="flex items-end">
                  <button type="button" className={cn(btnPrimary, "w-full lg:w-auto")} onClick={addNode}>
                    <Plus className="size-3.5" />
                    追加
                  </button>
                </div>
              </div>
              {state.endpoints.length === 0 && (
                <p className="mt-2 text-[10px] text-amber">还没有接入点，请先到「接入点」页添加 OpenAI 兼容 API。</p>
              )}
            </Panel>
          </div>

          <div className="space-y-4">
            <Panel title="调用链属性" bodyClassName="p-3">
              <div className="space-y-3">
                <Field label="名称">
                  <input
                    className={cn(inputCls, "font-mono")}
                    value={chain.name}
                    onChange={(e) => patchChain(chain.id, { name: e.target.value })}
                  />
                </Field>
                <Field label="说明">
                  <textarea
                    className={cn(inputCls, "min-h-[64px] resize-y")}
                    value={chain.desc}
                    onChange={(e) => patchChain(chain.id, { desc: e.target.value })}
                  />
                </Field>
                <label className="flex items-center justify-between rounded-md border border-line bg-white/[0.02] px-3 py-2">
                  <span className="text-[11px] text-fog/85">启用此调用链</span>
                  <input
                    type="checkbox"
                    checked={chain.enabled}
                    onChange={(e) => patchChain(chain.id, { enabled: e.target.checked })}
                    className="size-4 accent-lime"
                  />
                </label>
                <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
                  {[
                    { k: "节点", v: chainStats(chain).total },
                    { k: "可用", v: chainStats(chain).healthy },
                    { k: "封禁", v: chainStats(chain).banned },
                  ].map((s) => (
                    <div key={s.k} className="rounded-md border border-line bg-white/[0.02] px-2 py-1.5 text-center">
                      <div className="text-[9px] uppercase tracking-[0.1em] text-dim">{s.k}</div>
                      <div className="mt-0.5 text-sm font-semibold text-fog">{s.v}</div>
                    </div>
                  ))}
                </div>
                <button type="button" className={cn(btnDanger, "w-full")} onClick={() => removeChain(chain.id)}>
                  <Trash2 className="size-3.5" />
                  删除此调用链
                </button>
              </div>
            </Panel>

            <Panel title="编排说明" bodyClassName="p-3">
              <ul className="space-y-2 text-[11px] leading-relaxed text-dim">
                {[
                  "请求从第 1 跳开始，命中 429 / 5xx / 超时都会自动切到下一跳。",
                  "同一跳内若接入点挂了多个 key，会按「接入点」页选定的轮询策略换 key。",
                  "连续失败达到阈值后封禁该节点，封禁时长随失败次数指数增长。",
                  "封禁中的节点在本次编排里标记为红色，调用时直接跳过不再计时。",
                ].map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-lime/70" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-2 rounded-md border border-line bg-white/[0.02] px-2.5 py-2 font-mono text-[10px] text-dim">
                <Workflow className="size-3.5 text-lime/70" />
                {chain.nodes.length === 0
                  ? "空链：调用会立即返回错误"
                  : chain.nodes.map((n) => n.model).join("  →  ")}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-[10px] text-dim/80">
                <Layers className="size-3" />
                共 {state.chains.length} 条链 · 数据保存在本机浏览器
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({
  children,
  onClick,
  title,
  disabled,
  danger,
  active,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded border border-transparent p-1 transition-colors duration-200",
        disabled
          ? "cursor-not-allowed text-dim/30"
          : danger
            ? "text-dim hover:border-rose/30 hover:bg-rose/10 hover:text-rose"
            : active
              ? "border-lime/30 bg-lime/10 text-lime"
              : "text-dim hover:border-white/15 hover:bg-white/[0.05] hover:text-fog",
      )}
    >
      {children}
    </button>
  );
}

// 保留一个轻量工具导出，供同目录面板复用调用链排序文案（不引入额外文件）
export function describeChain(chain: Chain, endpoints: Endpoint[]): string {
  const names = chain.nodes.map((n) => {
    const ep = endpoints.find((e) => e.id === n.endpointId);
    return `${n.model}@${ep?.name ?? "已删除"}`;
  });
  return `${chain.name}: ${names.join(" → ") || "空链"}`;
}

const _unusedSave = Save;
const _unusedSectionLabel = SectionLabel;
void _unusedSave;
void _unusedSectionLabel;
