// 应用外壳：桌面侧边栏 + 移动端横向标签，负责全局导航与状态概览
import type { ReactNode } from "react";
import {
  Activity,
  Gauge,
  Package,
  Radar,
  Server,
  ShieldAlert,
  SquareTerminal,
  Workflow,
} from "lucide-react";
import { BRAND, TABS, type ShellStats, type TabKey } from "@/lib/site";
import { cn } from "@/lib/utils";
import { Dot } from "@/components/ui-kit";

const ICONS: Record<string, typeof Gauge> = {
  gauge: Gauge,
  server: Server,
  links: Workflow,
  shield: ShieldAlert,
  terminal: SquareTerminal,
  package: Package,
};

export interface AppShellProps {
  active: TabKey;
  onChange: (tab: TabKey) => void;
  stats: ShellStats;
  demo: boolean;
  onToggleDemo: () => void;
  children: ReactNode;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex size-8 items-center justify-center rounded-lg border border-lime/30 bg-lime/10">
        <span className="absolute inset-[5px] rounded-[4px] border border-lime/60" />
        <span className="size-1.5 rounded-full bg-lime shadow-[0_0_8px_rgba(201,242,77,0.9)]" />
      </div>
      <div className="min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[15px] font-semibold tracking-tight text-fog">{BRAND.name}</span>
          <span className="font-mono text-[10px] text-dim">v{BRAND.version}</span>
        </div>
        {!compact && <div className="truncate text-[10px] text-dim">{BRAND.cn}</div>}
      </div>
    </div>
  );
}

function DemoSwitch({ demo, onToggle }: { demo: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={demo}
      onClick={onToggle}
      className="group flex w-full items-center justify-between gap-2 rounded-md border border-line bg-white/[0.03] px-2.5 py-1.5 text-left transition-colors duration-200 hover:border-white/20"
    >
      <span className="min-w-0">
        <span className="block text-[11px] font-medium text-fog/90">
          {demo ? "演示模式" : "真实模式"}
        </span>
        <span className="block truncate text-[10px] text-dim">
          {demo ? "模拟上游波动" : "调用真实接口"}
        </span>
      </span>
      <span
        className={cn(
          "relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200",
          demo ? "bg-lime/80" : "bg-white/15",
        )}
      >
        <span
          className={cn(
            "absolute size-3 rounded-full bg-ink shadow transition-transform duration-200",
            demo ? "translate-x-3.5" : "translate-x-0.5",
          )}
        />
      </span>
    </button>
  );
}

function NavButton({
  tabKey,
  active,
  onChange,
  mobile = false,
}: {
  tabKey: TabKey;
  active: TabKey;
  onChange: (t: TabKey) => void;
  mobile?: boolean;
}) {
  const meta = TABS.find((t) => t.key === tabKey)!;
  const Icon = ICONS[meta.icon] ?? Gauge;
  const isActive = active === tabKey;
  if (mobile) {
    return (
      <button
        type="button"
        onClick={() => onChange(tabKey)}
        className={cn(
          "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors duration-200",
          isActive
            ? "border-lime/40 bg-lime/10 text-lime"
            : "border-line bg-white/[0.02] text-dim hover:text-fog",
        )}
      >
        <Icon className="size-3.5" />
        {meta.label}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onChange(tabKey)}
      className={cn(
        "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors duration-200",
        isActive ? "bg-white/[0.055] text-fog" : "text-dim hover:bg-white/[0.03] hover:text-fog/90",
      )}
    >
      <span
        className={cn(
          "absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-lime transition-opacity duration-200",
          isActive ? "opacity-100" : "opacity-0",
        )}
      />
      <Icon className={cn("size-4 shrink-0 transition-colors", isActive ? "text-lime" : "text-dim group-hover:text-fog/80")} />
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium leading-tight">{meta.label}</span>
        <span className="block truncate text-[10px] leading-tight text-dim/80">{meta.hint}</span>
      </span>
    </button>
  );
}

export function AppShell({ active, onChange, stats, demo, onToggleDemo, children }: AppShellProps) {
  return (
    <div className="relative min-h-screen bg-ink text-fog">
      <div className="pointer-events-none fixed inset-0 bg-glow" />
      <div className="pointer-events-none fixed inset-0 bg-grid opacity-40" />

      <div className="relative mx-auto flex w-full max-w-[1680px]">
        <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col border-r border-line bg-ink/70 backdrop-blur-md lg:flex">
          <div className="border-b border-line px-4 py-4">
            <Brand />
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
            {TABS.map((t) => (
              <NavButton key={t.key} tabKey={t.key} active={active} onChange={onChange} />
            ))}
          </nav>
          <div className="space-y-2 border-t border-line px-3 pb-2.5 pt-2.5">
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
              {[
                { k: "接入点", v: stats.endpoints },
                { k: "调用链", v: stats.chains },
                { k: "密钥", v: stats.keys },
                { k: "封禁中", v: stats.activeBans, danger: stats.activeBans > 0 },
              ].map((s) => (
                <div key={s.k} className="rounded-md border border-line bg-white/[0.02] px-2 py-1.5">
                  <div className="text-[9px] uppercase tracking-[0.12em] text-dim">{s.k}</div>
                  <div className={cn("mt-0.5 text-sm font-semibold tabular-nums", s.danger ? "text-rose" : "text-fog")}>
                    {s.v}
                  </div>
                </div>
              ))}
            </div>
            <DemoSwitch demo={demo} onToggle={onToggleDemo} />
            <div className="flex items-center gap-1.5 text-[10px] text-dim/80">
              <Dot tone="ok" pulse />
              本地运行时 · 数据仅存本机
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur-md lg:hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <Brand compact />
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5 rounded-full border border-line px-2 py-1 font-mono text-[10px] text-dim">
                  <Dot tone={demo ? "warn" : "ok"} /> {demo ? "DEMO" : "LIVE"}
                </span>
                <button
                  type="button"
                  onClick={onToggleDemo}
                  className="rounded-md border border-line px-2 py-1 text-[10px] text-fog/80"
                >
                  切换
                </button>
              </div>
            </div>
            <div className="flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {TABS.map((t) => (
                <NavButton key={t.key} tabKey={t.key} active={active} onChange={onChange} mobile />
              ))}
            </div>
          </header>

          <main className="min-w-0 flex-1 px-4 pb-16 pt-5 sm:px-6 lg:px-8 lg:pt-7">
            <div className="mx-auto w-full max-w-[1400px]">
              <div className="mb-5 hidden items-center gap-3 text-[10px] font-mono uppercase tracking-[0.2em] text-dim lg:flex">
                <Radar className="size-3.5 text-lime/70" />
                <span className="text-lime/80">relaydeck console</span>
                <span className="text-white/15">/</span>
                <span>{TABS.find((t) => t.key === active)?.label}</span>
                <span className="text-white/15">/</span>
                <span className="flex items-center gap-1.5">
                  <Activity className="size-3 text-dim" />
                  {stats.activeBans > 0 ? `${stats.activeBans} 个节点封禁中` : "全部节点健康"}
                </span>
              </div>
              {children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
