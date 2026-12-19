import { useMemo } from "react";
import { Ban, Flame, ShieldAlert, ShieldOff, Timer, Unlock } from "lucide-react";
import type { BanRecord, ChainNode, GatewayState, Settings, Update } from "@/lib/types";
import { banDurationForLevel, computeBan } from "@/lib/engine";
import { formatCountdown, formatDateTime, formatDuration } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import {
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
  type Tone,
} from "@/components/ui-kit";
import { cn } from "@/lib/utils";

export interface BansPanelProps {
  state: GatewayState;
  update: Update;
}

interface NodeRef {
  node: ChainNode;
  chainName: string;
  endpointName: string;
}

const LEVEL_TONE = (level: number): Tone => (level >= 4 ? "bad" : level >= 2 ? "warn" : "info");

function StatTile({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-panel/90 px-4 py-3">
      <SectionLabel>{label}</SectionLabel>
      <div className={cn("mt-2 font-mono text-2xl font-semibold leading-none tabular-nums", danger ? "text-rose" : "text-fog")}>
        {value}
      </div>
      {sub && <div className="mt-1.5 truncate text-[11px] text-dim">{sub}</div>}
    </div>
  );
}

export function BansPanel({ state, update }: BansPanelProps) {
  const now = useNow(1000);
  const { settings, bans } = state;

  const nodeIndex = useMemo(() => {
    const map = new Map<string, NodeRef>();
    for (const chain of state.chains) {
      for (const node of chain.nodes) {
        const endpoint = state.endpoints.find((e) => e.id === node.endpointId);
        map.set(node.id, { node, chainName: chain.name, endpointName: endpoint?.name ?? "已删除接入点" });
      }
    }
    return map;
  }, [state.chains, state.endpoints]);

  const activeBans = useMemo(
    () => bans.filter((b) => b.until > now).sort((a, b) => b.until - a.until),
    [bans, now],
  );
  const releasedBans = useMemo(
    () => bans.filter((b) => b.until <= now).sort((a, b) => b.until - a.until).slice(0, 6),
    [bans, now],
  );
  const longestLeft = activeBans[0] ? activeBans[0].until - now : 0;

  const strikes = useMemo(
    () =>
      Object.entries(state.strikes ?? {})
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1]),
    [state.strikes],
  );

  const ladder = useMemo(
    () => [1, 2, 3, 4, 5].map((level) => ({ level, ms: banDurationForLevel(level, settings) })),
    [settings],
  );
  const ladderMax = Math.max(...ladder.map((l) => l.ms), 1);

  const setSettings = (patch: Partial<Settings>) =>
    update((draft) => {
      draft.settings = { ...draft.settings, ...patch };
    });

  const releaseBan = (id: string) =>
    update((draft) => {
      draft.bans = draft.bans.filter((b) => b.id !== id);
    });

  const releaseAll = () =>
    update((draft) => {
      draft.bans = draft.bans.filter((b) => b.until <= Date.now());
    });

  const banNow = (ref: NodeRef) => {
    const prev = bans.filter((b) => b.nodeId === ref.node.id).sort((a, b) => b.until - a.until)[0];
    const record: BanRecord = computeBan(prev, settings, Date.now(), {
      node: ref.node,
      endpointName: ref.endpointName,
      reason: "手动封禁（运维操作）",
    });
    update((draft) => {
      draft.bans = draft.bans.filter((b) => b.nodeId !== ref.node.id);
      draft.bans.push(record);
      draft.strikes[ref.node.id] = 0;
    });
  };

  const setStrike = (nodeId: string, value: number) =>
    update((draft) => {
      draft.strikes[nodeId] = Math.max(0, value);
    });

  const resetAllStrikes = () =>
    update((draft) => {
      draft.strikes = {};
    });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="活跃封禁"
          value={String(activeBans.length)}
          sub={activeBans.length ? `最长剩余 ${formatDuration(longestLeft)}` : "当前无节点被封禁"}
          danger={activeBans.length > 0}
        />
        <StatTile label="触发阈值" value={`${settings.failThreshold} 次`} sub="连续失败达到即封禁" />
        <StatTile label="封禁倍率" value={`${settings.banFactor}×`} sub={`上限 ${formatDuration(settings.maxBanMs)}`} />
        <StatTile label="失败计数" value={String(strikes.length)} sub="尚未触发封禁的节点" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="阶梯封禁策略" subtitle="失败次数越多，封禁时长按倍率指数增长">
          <div className="grid gap-4 px-4 py-4 sm:grid-cols-2">
            <Field label="连续失败阈值" hint="同一节点连续失败达到该次数触发封禁">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.failThreshold}
                  onChange={(e) => setSettings({ failThreshold: Math.max(1, Number(e.target.value) || 1) })}
                  className={inputCls}
                />
                <span className="shrink-0 font-mono text-[11px] text-dim">次</span>
              </div>
            </Field>
            <Field label="一级封禁时长" hint="第 1 级封禁基准，之后逐级翻倍">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={5}
                  max={3600}
                  value={Math.round(settings.baseBanMs / 1000)}
                  onChange={(e) => setSettings({ baseBanMs: Math.max(5, Number(e.target.value) || 5) * 1000 })}
                  className={inputCls}
                />
                <span className="shrink-0 font-mono text-[11px] text-dim">秒</span>
              </div>
            </Field>
            <Field label="增长倍率" hint="每升级一次乘以该倍率">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={6}
                  step={0.5}
                  value={settings.banFactor}
                  onChange={(e) => setSettings({ banFactor: Math.min(6, Math.max(1, Number(e.target.value) || 1)) })}
                  className={inputCls}
                />
                <span className="shrink-0 font-mono text-[11px] text-dim">×</span>
              </div>
            </Field>
            <Field label="封禁上限" hint="无论等级多高都不超过该时长">
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={Math.round(settings.maxBanMs / 60000)}
                  onChange={(e) => setSettings({ maxBanMs: Math.max(1, Number(e.target.value) || 1) * 60000 })}
                  className={inputCls}
                />
                <span className="shrink-0 font-mono text-[11px] text-dim">分钟</span>
              </div>
            </Field>
            <Field label="时长抖动" hint="± 比例随机，避免同一时刻集体解封" className="sm:col-span-2">
              <input
                type="range"
                min={0}
                max={50}
                step={5}
                value={Math.round(settings.jitter * 100)}
                onChange={(e) => setSettings({ jitter: Number(e.target.value) / 100 })}
                className="w-full accent-lime"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-dim">
                <span>0%</span>
                <span className="text-lime">±{Math.round(settings.jitter * 100)}%</span>
                <span>50%</span>
              </div>
            </Field>
          </div>
        </Panel>

        <Panel title="封禁时长阶梯" subtitle="公式：基准 × 倍率^(等级-1)，带抖动并封顶">
          <div className="space-y-3 px-4 py-4">
            {ladder.map((item) => {
              const hit = activeBans.filter((b) => b.level === item.level).length;
              return (
                <div key={item.level} className="flex items-center gap-3">
                  <Pill tone={LEVEL_TONE(item.level)} className="w-[54px] justify-center">
                    L{item.level}
                  </Pill>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-500 ease-out",
                        item.level >= 4 ? "bg-rose" : item.level >= 2 ? "bg-amber" : "bg-cyan",
                      )}
                      style={{ width: `${Math.max(6, (item.ms / ladderMax) * 100)}%` }}
                    />
                  </div>
                  <span className="w-16 shrink-0 text-right font-mono text-[11px] text-fog/80 tabular-nums">
                    {formatDuration(item.ms)}
                  </span>
                  <span className="w-10 shrink-0 text-right font-mono text-[10px] text-dim">
                    {hit ? `${hit} 个` : "—"}
                  </span>
                </div>
              );
            })}
            <p className="rounded-lg border border-line bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-dim">
              同一节点在解封后 30 分钟内再次失败会被判定为「复发」，等级 +1；超过 30 分钟未复发则回到 L1。
              被跳过的节点不会消耗上游额度。
            </p>
          </div>
        </Panel>
      </div>

      <Panel
        title="封禁中的节点"
        subtitle="封禁期内请求直接跳过，不再发往该模型"
        actions={
          <button
            type="button"
            className={btnGhost}
            onClick={releaseAll}
            disabled={activeBans.length === 0}
          >
            <Unlock className="size-3.5" />
            全部解封
          </button>
        }
      >
        {activeBans.length === 0 ? (
          <Empty title="没有节点处于封禁状态" hint="当某节点连续失败达到阈值时会自动进入封禁，倒计时结束后恢复参与调用链。" />
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {activeBans.map((ban) => {
              const left = ban.until - now;
              const total = Math.max(1, ban.until - ban.bannedAt);
              const pct = Math.max(0, Math.min(100, (left / total) * 100));
              return (
                <li key={ban.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-rose/25 bg-rose/10">
                      <ShieldAlert className="size-4 text-rose" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-mono text-xs text-fog">{ban.model}</span>
                        <Pill tone={LEVEL_TONE(ban.level)}>L{ban.level}</Pill>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-dim">
                        {ban.endpointName} · {ban.reason || "上游失败"} · 封禁于 {formatDateTime(ban.bannedAt)}
                      </div>
                      <div className="mt-2 w-full max-w-xs">
                        <Meter value={pct} tone="bad" />
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <div className="font-mono text-sm font-semibold text-rose tabular-nums">{formatCountdown(left)}</div>
                      <div className="text-[10px] text-dim">剩余封禁</div>
                    </div>
                    <button type="button" className={btnDanger} onClick={() => releaseBan(ban.id)}>
                      <ShieldOff className="size-3.5" />
                      解除
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Panel
          title="失败计数表"
          subtitle="封禁前的连续失败累计，达到阈值即升级为封禁"
          actions={
            <button type="button" className={btnGhost} onClick={resetAllStrikes} disabled={strikes.length === 0}>
              <Timer className="size-3.5" />
              清零
            </button>
          }
        >
          {strikes.length === 0 ? (
            <Empty title="所有节点失败计数为 0" hint="节点失败一次计 1 分，成功一次自动归零；达到阈值立即封禁并切换到下一个模型。" />
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {strikes.map(([nodeId, count]) => {
                const ref = nodeIndex.get(nodeId);
                const label = ref?.node.model ?? nodeId;
                const need = Math.max(1, settings.failThreshold);
                return (
                  <li key={nodeId} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-xs text-fog">{label}</span>
                        <span className="shrink-0 font-mono text-[10px] text-dim">
                          {count}/{need}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-[11px] text-dim">
                        {ref ? `${ref.chainName} · ${ref.endpointName}` : "未在调用链中引用"}
                      </div>
                      <div className="mt-2">
                        <Meter value={(count / need) * 100} tone={count + 1 >= need ? "bad" : "warn"} />
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() => setStrike(nodeId, count + 1)}
                        aria-label="增加失败计数"
                      >
                        +1
                      </button>
                      <button type="button" className={btnGhost} onClick={() => setStrike(nodeId, 0)}>
                        归零
                      </button>
                      {ref && (
                        <button type="button" className={btnPrimary} onClick={() => banNow(ref)}>
                          <Ban className="size-3.5" />
                          立即封禁
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="最近解封" subtitle="到点自动恢复参与调用链">
          {releasedBans.length === 0 ? (
            <Empty title="还没有解封记录" hint="封禁到期后节点会自动回到调用链，无需手动操作。" />
          ) : (
            <ul className="divide-y divide-white/[0.06]">
              {releasedBans.map((ban) => (
                <li key={ban.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-lime/20 bg-lime/[0.08]">
                    <Flame className="size-3.5 text-lime/80" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[11px] text-fog/85">{ban.model}</div>
                    <div className="truncate text-[10px] text-dim">
                      L{ban.level} · {formatDateTime(ban.bannedAt)} 起
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-dim">已解封</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
