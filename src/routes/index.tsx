import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Play, RotateCcw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OverviewPanel } from "@/components/panels/OverviewPanel";
import { EndpointsPanel } from "@/components/panels/EndpointsPanel";
import { ChainsPanel } from "@/components/panels/ChainsPanel";
import { BansPanel } from "@/components/panels/BansPanel";
import { ConsolePanel } from "@/components/panels/ConsolePanel";
import { HandoffPanel } from "@/components/panels/HandoffPanel";
import { useGateway } from "@/lib/store";
import { useNow } from "@/lib/use-now";
import { TABS, type TabKey } from "@/lib/site";
import { btnGhost, btnPrimary } from "@/components/ui-kit";

export const Route = createFileRoute("/")({
  component: IndexPage,
});

function initialTab(): TabKey {
  if (typeof window === "undefined") return "overview";
  const param = new URLSearchParams(window.location.search).get("tab");
  return TABS.some((t) => t.key === param) ? (param as TabKey) : "overview";
}

function IndexPage() {
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [demo, setDemo] = useState(false);
  const { state, update, resetDemo } = useGateway();
  const now = useNow(1000);

  const meta = TABS.find((t) => t.key === tab) ?? TABS[0]!;

  const stats = useMemo(() => {
    const activeBans = state.bans.filter((b) => b.until > now).length;
    const keys = state.endpoints.reduce((sum, ep) => sum + ep.keys.length, 0);
    return { activeBans, chains: state.chains.length, endpoints: state.endpoints.length, keys, calls: state.logs.length };
  }, [state, now]);

  return (
    <AppShell
      active={tab}
      onChange={setTab}
      stats={stats}
      demo={demo}
      onToggleDemo={() => setDemo((v) => !v)}
    >
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-lime/70">{meta.key}</div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-fog sm:text-[28px]">{meta.label}</h1>
          <p className="mt-1 text-xs text-dim">{meta.hint}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/[0.03] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.1em] text-dim">
            <Sparkles className="size-3 text-lime/70" />
            {demo ? "demo 演练" : "live 调用"}
          </span>
          <button type="button" className={btnGhost} onClick={() => resetDemo()}>
            <RotateCcw className="size-3.5" />
            重置演示数据
          </button>
          {tab !== "console" && (
            <button type="button" className={btnPrimary} onClick={() => setTab("console")}>
              <Play className="size-3.5" />
              跑一次演练
            </button>
          )}
        </div>
      </div>

      {tab === "overview" && <OverviewPanel state={state} demo={demo} onGoto={setTab} />}
      {tab === "endpoints" && <EndpointsPanel state={state} update={update} />}
      {tab === "chains" && <ChainsPanel state={state} update={update} />}
      {tab === "bans" && <BansPanel state={state} update={update} />}
      {tab === "console" && <ConsolePanel state={state} update={update} demo={demo} />}
      {tab === "handoff" && <HandoffPanel state={state} update={update} />}
    </AppShell>
  );
}
