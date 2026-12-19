// 总览：链路健康度、实时事件流、密钥池水位与回退中转站
import { useMemo } from "react";
import {
  Activity,
  ArrowUpRight,
  Cable,
  CircleSlash,
  KeyRound,
  ShieldAlert,
  Timer,
  TrendingUp,
  Workflow,
  Zap,
} from "lucide-react";
import type { GatewayState } from "@/lib/types";
import type { TabKey } from "@/lib/site";
import { useNow } from "@/lib/use-now";
import { formatClock, formatCountdown, formatDuration, formatRelative, hostOf, maskSecret } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Meter, Panel, Pill, SectionLabel, TONE_TEXT, type Tone } from "@/components/ui-kit";

export interface OverviewPanelProps {
  state: GatewayState;
  demo: boolean;
  onGoto: (tab: TabKey) => void;
}

interface MetricProps {
  label: string;
  value: string;
  suffix?: string;
  hint: string;
  tone: Tone;
  icon: typeof Zap;
  ratio: number;
}

function MetricCard({ label, value, suffix, hint, tone, icon: Icon, ratio }: MetricProps) {
  const bar: Record<Tone, string> = {
    ok: "bg-lime",
    warn: "bg-amber",
    bad: "bg-rose",
    idle: "bg-white/30",
    info: "bg-cyan",
  };
  return (
    <div className="group relative overflow-hidden rounded-xl border border-line bg-panel/90 px-4 py-3.5 transition-colors duration-200 hover:border-line-strong">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
      <div className="flex items-start justify-between gap-2">
        <SectionLabel>{label}</SectionLabel>
        <Icon className={cn("size-3.5", TONE_TEXT[tone])} />
      </div>
      <div className="mt-2.5 flex items-baseline gap-1">
        <span className="font-mono text-[26px] font-semibold leading-none tracking-tight text-fog tabular-nums">{value}</span>
        {suffix && <span className="text-[11px] text-dim">{suffix}</span>}
      </div>
      <div className="mt-2 text-[10.5px] leading-relaxed text-dim">{hint}</div>
      <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
        <div
          className={cn("h-full rounded-full transition-[width] duration-700 ease-out", bar[tone])}
          style={{ width: `${Math.max(3, Math.min(100, ratio))}%` }}
        />
      </div>
    </div>
  );
}

function nodeState(node: { id: string; enabled: boolean; endpointId: string }, state: GatewayState, now: number) {
  const ban = state.bans.find((b) => b.nodeId === node.id && b.until > now);
  if (!node.enabled) return { tone: "idle" as Tone, text: "已停用" };
  if (ban) return { tone: "bad" as Tone, text: `封禁 ${formatCountdown(ban.until - now)}` };
  const ep = state.endpoints.find((e) => e.id === node.endpointId);
  if (!ep || !ep.enabled) return { tone: "idle" as Tone, text: ep ? "接入点停用" : "接入点缺失" };
  const readyKeys = ep.keys.filter((k) => k.enabled && k.secret.trim() && k.cooldownUntil <= now);
  if (ep.keys.length > 0 && readyKeys.length === 0) return { tone: "warn" as Tone, text: "密钥冷却中" };
  return { tone: "ok" as Tone, text: "可调度" };
}

export function OverviewPanel({ state, demo, onGoto }: OverviewPanelProps) {
  const now = useNow(1000);

  const stats = useMemo(() => {
    const activeBans = state.bans.filter((b) => b.until > now);
    const bannedIds = new Set(activeBans.map((b) => b.nodeId));
    const nodes = state.chains.flatMap((c) => c.nodes);
    const enabled = nodes.filter((n) => n.enabled);
    const healthy = enabled.filter((n) => !bannedIds.has(n.id));
    const keys = state.endpoints.flatMap((ep) => ep.keys);
    const readyKeys = state.endpoints.flatMap((ep) =>
      ep.enabled ? ep.keys.filter((k) => k.enabled && k.secret.trim().length > 0 && k.cooldownUntil <= now) : [],
    );
    const recent = state.logs.slice(0, 20);
    const failed = recent.filter((l) => !l.ok).length;
    const failRate = recent.length ? Math.round((failed / recent.length) * 100) : 0;
    const avgLatency = recent.length
      ? Math.round(recent.reduce((sum, l) => sum + l.latencyMs, 0) / recent.length)
      : 0;
    return {
      activeBans,
      totalNodes: enabled.length,
      healthy: healthy.length,
      healthRate: enabled.length ? Math.round((healthy.length / enabled.length) * 100) : 0,
      keys: keys.length,
      readyKeys: readyKeys.length,
      failRate,
      recentCount: recent.length,
      avgLatency,
      totalCalls: keys.reduce((s, k) => s + k.totalCalls, 0),
    };
  }, [state, now]);

  const nodeStats = useMemo(() => {
    const map = new Map<string, { model: string; calls: number; ok: number; rescued: number; latency: number }>();
    for (const log of state.logs) {
      log.attempts.forEach((a, idx) => {
        if (a.status === "skipped") return;
        const cur = map.get(a.nodeId) ?? { model: a.model, calls: 0, ok: 0, rescued: 0, latency: 0 };
        cur.calls += 1;
        if (a.status === "success") {
          cur.ok += 1;
          if (idx > 0) cur.rescued += 1;
          cur.latency += a.latencyMs;
        }
        map.set(a.nodeId, cur);
      });
    }
    return [...map.entries()]
      .map(([nodeId, v]) => ({
        nodeId,
        model: v.model,
        calls: v.calls,
        rate: v.calls ? Math.round((v.ok / v.calls) * 100) : 0,
        rescued: v.rescued,
        avg: v.ok ? Math.round(v.latency / v.ok) : 0,
      }))
      .sort((a, b) => b.rescued - a.rescued || b.rate - a.rate)
      .slice(0, 5);
  }, [state.logs]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="节点健康度"
          value={`${stats.healthRate}`}
          suffix="%"
          hint={`${stats.healthy}/${stats.totalNodes} 个节点可调度，封禁与停用已剔除`}
          tone={stats.healthRate >= 70 ? "ok" : stats.healthRate >= 40 ? "warn" : "bad"}
          icon={Activity}
          ratio={stats.healthRate}
        />
        <MetricCard
          label="封禁中节点"
          value={String(stats.activeBans.length)}
          suffix="个"
          hint={stats.activeBans.length ? `最久剩余 ${formatDuration(Math.max(...stats.activeBans.map((b) => b.until - now)))}` : "链路全绿，无节点被摘除"}
          tone={stats.activeBans.length ? "bad" : "ok"}
          icon={ShieldAlert}
          ratio={stats.activeBans.length ? Math.min(100, stats.activeBans.length * 25) : 4}
        />
        <MetricCard
          label="可用密钥"
          value={`${stats.readyKeys}`}
          suffix={`/ ${stats.keys}`}
          hint={`累计调用 ${stats.totalCalls.toLocaleString("en-US")} 次，多 key 轮询分散限速`}
          tone={stats.readyKeys === 0 ? "bad" : stats.readyKeys < stats.keys ? "warn" : "ok"}
          icon={KeyRound}
          ratio={stats.keys ? (stats.readyKeys / stats.keys) * 100 : 0}
        />
        <MetricCard
          label="近期失败率"
          value={`${stats.failRate}`}
          suffix="%"
          hint={`最近 ${stats.recentCount} 次请求，平均耗时 ${formatDuration(stats.avgLatency)}`}
          tone={stats.failRate > 40 ? "bad" : stats.failRate > 15 ? "warn" : "ok"}
          icon={TrendingUp}
          ratio={100 - stats.failRate}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="调用链健康"
          subtitle="从左到右为回退顺序，封禁节点会被直接跳过"
          actions={
            <button
              type="button"
              onClick={() => onGoto("chains")}
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-dim transition-colors hover:border-lime/40 hover:text-lime"
            >
              编排 <ArrowUpRight className="size-3" />
            </button>
          }
          bodyClassName="divide-y divide-line"
        >
          {state.chains.length === 0 && (
            <div className="px-4 py-10 text-center text-xs text-dim">还没有调用链，先去「调用链」新建一条</div>
          )}
          {state.chains.map((chain) => {
            const usable = chain.nodes.filter((n) => nodeState(n, state, now).tone === "ok").length;
            return (
              <div key={chain.id} className="px-4 py-3.5 transition-colors duration-200 hover:bg-white/[0.015]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Workflow className={cn("size-3.5 shrink-0", chain.enabled ? "text-lime/80" : "text-dim")} />
                    <span className="truncate font-mono text-xs font-medium text-fog">{chain.name}</span>
                    <Pill tone={chain.enabled ? "ok" : "idle"}>{chain.enabled ? "运行中" : "已停用"}</Pill>
                  </div>
                  <span className="font-mono text-[10px] text-dim tabular-nums">
                    {usable}/{chain.nodes.length} 可用
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {chain.nodes.map((node, idx) => {
                    const st = nodeState(node, state, now);
                    const ep = state.endpoints.find((e) => e.id === node.endpointId);
                    const border: Record<Tone, string> = {
                      ok: "border-lime/25 bg-lime/[0.06]",
                      warn: "border-amber/25 bg-amber/[0.06]",
                      bad: "border-rose/30 bg-rose/[0.07]",
                      idle: "border-line bg-white/[0.02]",
                      info: "border-cyan/25 bg-cyan/[0.06]",
                    };
                    return (
                      <div key={node.id} className="flex items-center gap-1.5">
                        <div
                          className={cn(
                            "rounded-md border px-2 py-1.5 transition-transform duration-200 hover:-translate-y-0.5",
                            border[st.tone],
                          )}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "size-1.5 rounded-full",
                                st.tone === "ok"
                                  ? "bg-lime"
                                  : st.tone === "warn"
                                    ? "bg-amber"
                                    : st.tone === "bad"
                                      ? "bg-rose"
                                      : "bg-white/25",
                              )}
                            />
                            <span className="font-mono text-[11px] text-fog/90">{node.model}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[9.5px] text-dim">
                            <span className="truncate">{ep?.name ?? "接入点缺失"}</span>
                            <span className="text-white/20">·</span>
                            <span className={TONE_TEXT[st.tone]}>{st.text}</span>
                          </div>
                        </div>
                        {idx < chain.nodes.length - 1 && <span className="text-[10px] text-white/20">→</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </Panel>

        <Panel
          title="实时事件"
          subtitle={demo ? "演示模式 · 结果由模拟引擎生成" : "真实模式 · 调用外部接口"}
          actions={<span className="font-mono text-[10px] text-dim">{formatClock(now)}</span>}
          bodyClassName="max-h-[336px] overflow-y-auto"
        >
          {state.logs.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-dim">暂无调用记录，去「调试台」跑一次</div>
          ) : (
            <ul className="divide-y divide-line">
              {state.logs.slice(0, 8).map((log) => (
                <li key={log.id}>
                  <button
                    type="button"
                    onClick={() => onGoto("console")}
                    className="group flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition-colors duration-200 hover:bg-white/[0.02]"
                  >
                    <span
                      className={cn(
                        "mt-1 size-1.5 shrink-0 rounded-full",
                        log.ok ? "bg-lime shadow-[0_0_8px_rgba(201,242,77,0.7)]" : "bg-rose",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] text-fog/90">{log.chainName}</span>
                        <span className="shrink-0 font-mono text-[10px] text-dim">{formatRelative(log.at, now)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[10.5px] text-dim">
                        {log.attempts.length} 跳 · {log.attempts.filter((a) => a.status === "skipped").length} 跳过 ·{" "}
                        {formatDuration(log.latencyMs)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel
          className="lg:col-span-3"
          title="密钥池水位"
          subtitle="同一接入点的多个 key 轮流调度，连续失败会单独冷却"
          actions={
            <button
              type="button"
              onClick={() => onGoto("endpoints")}
              className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] text-dim transition-colors hover:border-lime/40 hover:text-lime"
            >
              管理 <ArrowUpRight className="size-3" />
            </button>
          }
          bodyClassName="divide-y divide-line"
        >
          {state.endpoints.map((ep) => {
            const cooling = ep.keys.filter((k) => k.cooldownUntil > now).length;
            return (
              <div key={ep.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Cable className="size-3.5 shrink-0 text-cyan/70" />
                    <span className="truncate text-xs font-medium text-fog">{ep.name}</span>
                    <span className="truncate font-mono text-[10px] text-dim">{hostOf(ep.baseUrl)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {cooling > 0 && <Pill tone="warn">{cooling} 冷却</Pill>}
                    <Pill tone={ep.enabled ? "ok" : "idle"}>{ep.keys.length} keys</Pill>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {ep.keys.length === 0 && <span className="text-[10.5px] text-dim">尚未配置密钥</span>}
                  {ep.keys.map((k) => {
                    const inCooldown = k.cooldownUntil > now;
                    const tone: Tone = !k.enabled || !ep.enabled ? "idle" : inCooldown ? "warn" : "ok";
                    return (
                      <span
                        key={k.id}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10px]",
                          tone === "ok"
                            ? "border-lime/20 bg-lime/[0.05] text-fog/85"
                            : tone === "warn"
                              ? "border-amber/25 bg-amber/[0.06] text-amber"
                              : "border-line bg-white/[0.02] text-dim",
                        )}
                        title={`${k.label} · ${k.totalCalls} 次调用`}
                      >
                        <span
                          className={cn(
                            "size-1 rounded-full",
                            tone === "ok" ? "bg-lime" : tone === "warn" ? "bg-amber" : "bg-white/25",
                          )}
                        />
                        {maskSecret(k.secret)}
                        <span className="text-dim">{inCooldown ? formatCountdown(k.cooldownUntil - now) : `${k.totalCalls}`}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </Panel>

        <Panel
          className="lg:col-span-2"
          title="回退中转站"
          subtitle="谁在实际兜住失败的请求"
          actions={<Zap className="size-3.5 text-lime/70" />}
          bodyClassName="divide-y divide-line"
        >
          {nodeStats.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
              <CircleSlash className="size-5 text-dim" />
              <span className="text-xs text-dim">还没有可统计的调用</span>
            </div>
          ) : (
            nodeStats.map((s) => (
              <div key={s.nodeId} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] text-fog/90">{s.model}</span>
                  <span className={cn("shrink-0 font-mono text-[11px] tabular-nums", s.rate >= 80 ? "text-lime" : s.rate >= 50 ? "text-amber" : "text-rose")}>
                    {s.rate}%
                  </span>
                </div>
                <div className="mt-1.5">
                  <Meter value={s.rate} tone={s.rate >= 80 ? "ok" : s.rate >= 50 ? "warn" : "bad"} />
                </div>
                <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-dim">
                  <span className="inline-flex items-center gap-1">
                    <Timer className="size-2.5" /> {formatDuration(s.avg)}
                  </span>
                  <span>{s.calls} 次尝试 · 兜底 {s.rescued} 次</span>
                </div>
              </div>
            ))
          )}
        </Panel>
      </div>

      {demo && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber/25 bg-amber/[0.06] px-3.5 py-2.5 text-[11px] text-amber">
          <ShieldAlert className="size-3.5" />
          当前为演示模式：失败与延迟由本地模拟引擎生成，不会消耗真实额度。关闭演示模式后调试台会直连你配置的接入点。
        </div>
      )}
    </div>
  );
}
