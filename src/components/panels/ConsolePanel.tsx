// 调试台：跑一次真实/演示的回退演练，逐跳记录每个模型的成败，并把结果写回运行时状态
import { useMemo, useState } from "react";
import {
  ArrowDown,
  CheckCircle2,
  Clock,
  Loader2,
  MinusCircle,
  Play,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import type { Attempt, GatewayState, RunResult, Update } from "@/lib/types";
import { applyRunResult, runChain } from "@/lib/engine";
import { formatClock, formatDuration, formatRelative } from "@/lib/format";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";
import {
  btnGhost,
  btnPrimary,
  Dot,
  Empty,
  Field,
  inputCls,
  Panel,
  Pill,
  SectionLabel,
  type Tone,
} from "@/components/ui-kit";

export interface ConsolePanelProps {
  state: GatewayState;
  update: Update;
  demo: boolean;
}

const PROMPT_SAMPLES = [
  "用一句话解释什么是多模型统一网关",
  "把这句 SQL 改写成窗口函数：select * from orders where amount > 100",
  "给我三个线上接口降级方案，每个一句话",
];

const STATUS_TONE: Record<Attempt["status"], Tone> = {
  success: "ok",
  failed: "bad",
  skipped: "warn",
};

const STATUS_TEXT: Record<Attempt["status"], string> = {
  success: "成功",
  failed: "失败",
  skipped: "跳过",
};

function StatusIcon({ status }: { status: Attempt["status"] }) {
  if (status === "success") return <CheckCircle2 className="size-3.5 text-lime" />;
  if (status === "failed") return <XCircle className="size-3.5 text-rose" />;
  return <MinusCircle className="size-3.5 text-amber" />;
}

function TraceRow({ attempt, index }: { attempt: Attempt; index: number }) {
  const tone = STATUS_TONE[attempt.status];
  return (
    <li className="rd-rise relative rounded-lg border border-line bg-white/[0.02] p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="font-mono text-[10px] text-dim">#{String(index + 1).padStart(2, "0")}</span>
        <StatusIcon status={attempt.status} />
        <span className="font-mono text-xs font-medium text-fog">{attempt.model}</span>
        <Pill tone={tone}>{STATUS_TEXT[attempt.status]}</Pill>
        <span className="text-[11px] text-dim">{attempt.endpointName}</span>
        <span className="ml-auto flex items-center gap-2 font-mono text-[10px] text-dim">
          {attempt.keyLabel !== "—" && <span className="rounded bg-white/[0.05] px-1.5 py-0.5">{attempt.keyLabel}</span>}
          <span className="tabular-nums">{attempt.latencyMs}ms</span>
          {attempt.statusCode && <span className="text-rose/80">{attempt.statusCode}</span>}
        </span>
      </div>
      {(attempt.error || attempt.note) && (
        <p className={cn("mt-1.5 font-mono text-[10.5px] leading-relaxed", attempt.status === "skipped" ? "text-amber/90" : "text-rose/85")}>
          {attempt.note ? `${attempt.note}${attempt.error ? " · " : ""}` : ""}
          {attempt.error}
        </p>
      )}
    </li>
  );
}

export function ConsolePanel({ state, update, demo }: ConsolePanelProps) {
  const now = useNow(500);
  const [chainId, setChainId] = useState<string>(() => state.chains[0]?.id ?? "");
  const [prompt, setPrompt] = useState(PROMPT_SAMPLES[0]!);
  const [running, setRunning] = useState(false);
  const [live, setLive] = useState<Attempt[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [openLogId, setOpenLogId] = useState<string | null>(null);

  const chain = useMemo(() => state.chains.find((c) => c.id === chainId) ?? state.chains[0], [state.chains, chainId]);
  const activeBans = state.bans.filter((b) => b.until > now);
  const elapsed = startedAt ? (running ? now - startedAt : (result?.latencyMs ?? 0)) : 0;
  const openLog = state.logs.find((l) => l.id === openLogId) ?? null;

  const run = async () => {
    if (!chain) {
      setError("还没有可用的调用链，请先在「调用链」里创建");
      return;
    }
    if (!prompt.trim()) {
      setError("请输入要发送的 prompt");
      return;
    }
    setRunning(true);
    setLive([]);
    setResult(null);
    setError("");
    setStartedAt(Date.now());
    const res = await runChain({
      chain,
      endpoints: state.endpoints,
      settings: state.settings,
      bans: state.bans,
      strikes: state.strikes,
      prompt,
      simulate: demo,
      onAttempt: (attempt) => setLive((prev) => [...prev, attempt]),
    });
    update((draft) => {
      applyRunResult(draft, chain, prompt, res);
    });
    setResult(res);
    setRunning(false);
  };

  const trace = running ? live : (result?.attempts ?? live);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        <Panel
          title="请求演练"
          subtitle={`${demo ? "演示模式：按节点失败概率模拟上游波动" : "真实模式：直接请求上游 OpenAI 兼容接口"} · 当前链 ${chain?.nodes.length ?? 0} 个节点`}
          actions={
            <Pill tone={demo ? "warn" : "info"}>
              <Dot tone={demo ? "warn" : "info"} pulse={running} />
              {demo ? "DEMO" : "LIVE"}
            </Pill>
          }
          bodyClassName="space-y-3 p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <Field label="调用链">
              <select value={chainId} onChange={(e) => setChainId(e.target.value)} className={inputCls}>
                {state.chains.length === 0 && <option value="">暂无调用链</option>}
                {state.chains.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.nodes.length} 节点
                  </option>
                ))}
              </select>
            </Field>
            <button type="button" onClick={run} disabled={running} className={cn(btnPrimary, "h-[38px] px-4")}>
              {running ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
              {running ? "运行中" : "运行演练"}
            </button>
          </div>

          <Field label="Prompt" hint="回车不提交，点击右侧按钮开始；失败即自动切换下一个模型">
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder="输入要发给模型的指令…"
              className={cn(inputCls, "resize-none font-mono text-[12.5px] leading-relaxed")}
            />
          </Field>

          <div className="flex flex-wrap gap-1.5">
            {PROMPT_SAMPLES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPrompt(s)}
                className="rounded-full border border-line px-2.5 py-1 text-[10.5px] text-dim transition-colors duration-200 hover:border-lime/40 hover:text-lime"
              >
                {s.slice(0, 18)}…
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 font-mono text-[10px] text-dim">
            <span className="flex items-center gap-1.5">
              <Clock className="size-3" /> 耗时 <span className="tabular-nums text-fog/80">{formatDuration(elapsed)}</span>
            </span>
            <span>失败阈值 {state.settings.failThreshold} 次</span>
            <span>一级封禁 {formatDuration(state.settings.baseBanMs)}</span>
            <span>倍数 ×{state.settings.banFactor}</span>
            <span className="text-amber/80">跳过封禁节点 {activeBans.length} 个</span>
          </div>

          {error && <p className="rounded-md border border-rose/30 bg-rose/[0.08] px-3 py-2 text-[11px] text-rose">{error}</p>}
        </Panel>

        <Panel
          title="回退轨迹"
          subtitle="按调用链顺序逐跳记录，封禁节点会被直接跳过"
          actions={
            <span className="font-mono text-[10px] text-dim">
              {trace.length} 跳 · {result ? (result.ok ? "命中" : "全部失败") : running ? "进行中" : "待运行"}
            </span>
          }
          bodyClassName="p-4"
        >
          {trace.length === 0 ? (
            <Empty title="还没有这次运行的轨迹" hint="点击「运行演练」后，这里会实时出现每个模型的尝试结果、状态码与耗时。" />
          ) : (
            <ol className="space-y-2">
              {trace.map((attempt, i) => (
                <TraceRow key={`${attempt.nodeId}-${i}`} attempt={attempt} index={i} />
              ))}
              {running && (
                <li className="flex items-center gap-2 px-1 font-mono text-[10px] text-dim">
                  <Loader2 className="size-3 animate-spin text-lime" />
                  正在尝试下一个节点…
                </li>
              )}
            </ol>
          )}
        </Panel>

        <Panel title="最终返回" subtitle={result ? `${formatDuration(result.latencyMs)} · ${result.attempts.length} 跳` : "运行后展示"} bodyClassName="p-4">
          {!result ? (
            <p className="text-[11px] text-dim">尚未运行。演示模式下不会产生真实请求，真实模式会带上当前 key 访问上游。</p>
          ) : result.ok ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Pill tone="ok">
                  <CheckCircle2 className="size-3" /> 成功返回
                </Pill>
                <span className="font-mono text-[10px] text-dim">
                  {result.attempts.filter((a) => a.status === "failed").length} 次失败后命中
                </span>
              </div>
              <p className="rounded-lg border border-lime/20 bg-lime/[0.06] p-3 text-[12.5px] leading-relaxed text-fog/95">
                {result.text}
              </p>
              {result.newBans.length > 0 && (
                <p className="font-mono text-[10px] text-amber/90">
                  本次触发 {result.newBans.length} 条封禁：{result.newBans.map((b) => `${b.model} L${b.level}`).join("、")}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <Pill tone="bad">
                <XCircle className="size-3" /> 调用链耗尽
              </Pill>
              <p className="rounded-lg border border-rose/25 bg-rose/[0.07] p-3 font-mono text-[11.5px] leading-relaxed text-rose/90">
                {result.error}
              </p>
              <p className="text-[10.5px] text-dim">
                建议：在「接入点」补充备用 key，或在「调用链」追加低成本兜底模型。
              </p>
            </div>
          )}
        </Panel>
      </div>

      <div className="space-y-4">
        <Panel
          title="运行日志"
          subtitle="最近 40 次调用，点击查看逐跳明细"
          actions={
            <button
              type="button"
              onClick={() =>
                update((draft) => {
                  draft.logs = [];
                })
              }
              className={cn(btnGhost, "px-2 py-1 text-[10px]")}
            >
              <Trash2 className="size-3" />
              清空
            </button>
          }
          bodyClassName="max-h-[520px] overflow-y-auto p-2"
        >
          {state.logs.length === 0 ? (
            <Empty title="暂无调用记录" hint="演练或真实调用结束后，记录会保存在这里。" />
          ) : (
            <ul className="space-y-1">
              {state.logs.map((log) => {
                const isOpen = openLogId === log.id;
                return (
                  <li key={log.id}>
                    <button
                      type="button"
                      onClick={() => setOpenLogId(isOpen ? null : log.id)}
                      className={cn(
                        "w-full rounded-md border px-2.5 py-2 text-left transition-colors duration-200",
                        isOpen
                          ? "border-lime/30 bg-lime/[0.06]"
                          : "border-transparent bg-white/[0.02] hover:border-line-strong hover:bg-white/[0.04]",
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Dot tone={log.ok ? "ok" : "bad"} />
                        <span className="font-mono text-[11px] text-fog/90">{log.chainName}</span>
                        <Pill tone={log.ok ? "ok" : "bad"} className="ml-auto py-0">
                          {log.attempts.length} 跳
                        </Pill>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-dim">
                        <span className="truncate pr-2">{log.prompt || "（空指令）"}</span>
                        <span className="shrink-0 tabular-nums">{formatRelative(log.at, now)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel
          title="明细回放"
          subtitle={openLog ? `${formatClock(openLog.at)} · ${openLog.ok ? "成功" : "失败"}` : "选择左侧日志"}
          bodyClassName="p-4"
        >
          {!openLog ? (
            <Empty title="未选择记录" hint="日志列表任意一条点击后可查看每个节点的执行顺序。" />
          ) : (
            <div className="space-y-3">
              <div className="rounded-md border border-line bg-ink/60 p-2.5 font-mono text-[10.5px] leading-relaxed text-dim">
                <span className="text-lime/70">prompt › </span>
                {openLog.prompt || "（空指令）"}
              </div>
              <ol className="space-y-1.5">
                {openLog.attempts.map((attempt, i) => (
                  <li key={`${attempt.nodeId}-${i}`} className="flex items-center gap-2 rounded-md border border-line bg-white/[0.02] px-2 py-1.5">
                    <StatusIcon status={attempt.status} />
                    <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-fog/85">{attempt.model}</span>
                    <span className="font-mono text-[10px] tabular-nums text-dim">{attempt.latencyMs}ms</span>
                  </li>
                ))}
              </ol>
              {openLog.text ? (
                <p className="rounded-md border border-line bg-white/[0.02] p-2.5 text-[11.5px] leading-relaxed text-fog/85">
                  {openLog.text}
                </p>
              ) : (
                <p className="font-mono text-[10.5px] text-rose/85">本次无返回内容</p>
              )}
            </div>
          )}
        </Panel>

        <div className="rounded-xl border border-line bg-panel/70 p-4">
          <div className="flex items-center gap-2">
            <Terminal className="size-3.5 text-lime/70" />
            <SectionLabel>怎么验证</SectionLabel>
          </div>
          <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-dim">
            <li className="flex gap-2">
              <Zap className="mt-0.5 size-3 shrink-0 text-lime/60" />
              演示模式会按节点的失败概率随机制造 429/503，用来观察回退与封禁是否生效。
            </li>
            <li className="flex gap-2">
              <ArrowDown className="mt-0.5 size-3 shrink-0 text-cyan/60" />
              连续失败达到阈值后，节点进入阶梯封禁，下一跳轨迹里会标记为「跳过」。
            </li>
            <li className="flex gap-2">
              <Clock className="mt-0.5 size-3 shrink-0 text-amber/60" />
              切换成真实模式即走你配置的 baseUrl 与 key，失败会自动换 key、换模型。
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
