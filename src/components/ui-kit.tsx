// 共享 UI 基元：所有面板复用，保证暗色控制台视觉统一
import type { ReactNode } from "react";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

export type Tone = "ok" | "warn" | "bad" | "idle" | "info";

export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-lime",
  warn: "text-amber",
  bad: "text-rose",
  idle: "text-dim",
  info: "text-cyan",
};

export const TONE_BG: Record<Tone, string> = {
  ok: "bg-lime/10 border-lime/30 text-lime",
  warn: "bg-amber/10 border-amber/30 text-amber",
  bad: "bg-rose/10 border-rose/30 text-rose",
  idle: "bg-white/[0.04] border-white/10 text-dim",
  info: "bg-cyan/10 border-cyan/30 text-cyan",
};

export const TONE_DOT: Record<Tone, string> = {
  ok: "bg-lime shadow-[0_0_10px_rgba(201,242,77,0.7)]",
  warn: "bg-amber shadow-[0_0_10px_rgba(255,194,75,0.6)]",
  bad: "bg-rose shadow-[0_0_10px_rgba(255,107,87,0.6)]",
  idle: "bg-white/25",
  info: "bg-cyan shadow-[0_0_10px_rgba(90,224,255,0.6)]",
};

export function Dot({ tone = "idle", pulse = false, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-1.5 shrink-0 rounded-full", TONE_DOT[tone], className)}>
      {pulse && <span className={cn("absolute inset-0 animate-ping rounded-full opacity-60", TONE_DOT[tone])} />}
    </span>
  );
}

export function Pill({ tone = "idle", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.08em]",
        TONE_BG[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-xl border border-line bg-panel/90 shadow-[0_1px_0_rgba(255,255,255,0.04)_inset,0_16px_40px_-28px_rgba(0,0,0,0.9)]",
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="truncate text-sm font-semibold tracking-tight text-fog">{title}</h2>}
            {subtitle && <p className="mt-0.5 truncate text-[11px] text-dim">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("relative", bodyClassName)}>{children}</div>
    </section>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("text-[10px] font-semibold uppercase tracking-[0.18em] text-dim", className)}>{children}</div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "idle",
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  tone?: Tone;
}) {
  return (
    <div className="rounded-xl border border-line bg-panel/90 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <SectionLabel>{label}</SectionLabel>
        <Dot tone={tone} />
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold leading-none tracking-tight text-fog tabular-nums">{value}</div>
      {sub && <div className="mt-1.5 text-[11px] text-dim">{sub}</div>}
    </div>
  );
}

export function Meter({ value, tone = "ok", className }: { value: number; tone?: Tone; className?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  const bar: Record<Tone, string> = {
    ok: "bg-lime",
    warn: "bg-amber",
    bad: "bg-rose",
    idle: "bg-white/30",
    info: "bg-cyan",
  };
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out", bar[tone])} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="flex size-10 items-center justify-center rounded-full border border-dashed border-white/15 text-dim">
        <span className="font-mono text-sm">∅</span>
      </div>
      <p className="text-sm text-fog/80">{title}</p>
      {hint && <p className="max-w-sm text-[11px] leading-relaxed text-dim">{hint}</p>}
      {action}
    </div>
  );
}

export function CopyButton({ value, label = "复制", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setDone(true);
      window.setTimeout(() => setDone(false), 1600);
    } catch {
      setDone(false);
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-line bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-fog/80 transition-colors duration-200 hover:border-lime/40 hover:text-lime",
        className,
      )}
    >
      {done ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {done ? "已复制" : label}
    </button>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="block text-[11px] font-medium text-dim">{label}</span>
      {children}
      {hint && <span className="block text-[10px] text-dim/70">{hint}</span>}
    </label>
  );
}

/** 暗色输入框统一样式 */
export const inputCls =
  "w-full rounded-md border border-line bg-ink/70 px-3 py-2 text-sm text-fog placeholder:text-dim/60 outline-none transition-colors duration-200 focus:border-lime/50 focus:ring-2 focus:ring-lime/15";

export const btnPrimary =
  "inline-flex items-center justify-center gap-1.5 rounded-md bg-lime px-3 py-2 text-xs font-semibold text-ink transition-all duration-200 hover:bg-lime/90 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40";

export const btnGhost =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-line bg-white/[0.03] px-3 py-2 text-xs text-fog/85 transition-colors duration-200 hover:border-white/25 hover:text-fog disabled:cursor-not-allowed disabled:opacity-40";

export const btnDanger =
  "inline-flex items-center justify-center gap-1.5 rounded-md border border-rose/30 bg-rose/10 px-3 py-2 text-xs text-rose transition-colors duration-200 hover:bg-rose/20";
