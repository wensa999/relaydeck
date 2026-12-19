// 部署交付：整套配置的 JSON 导入导出 + 宿主接入代码示例 + 可移植性说明
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Braces,
  Check,
  Copy,
  Database,
  FileJson,
  FolderTree,
  HardDriveDownload,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { GatewayState, Update } from "@/lib/types";
import { useGateway } from "@/lib/store";
import { BRAND } from "@/lib/site";
import { clamp } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CopyButton,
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

export interface HandoffPanelProps {
  state: GatewayState;
  update: Update;
}

type SnippetKey = "curl" | "node" | "python" | "engine";

const SNIPPETS: { key: SnippetKey; label: string; lang: string }[] = [
  { key: "curl", label: "curl", lang: "bash" },
  { key: "node", label: "Node / TS", lang: "ts" },
  { key: "python", label: "Python", lang: "py" },
  { key: "engine", label: "网关侧配置", lang: "json" },
];

const FILE_TREE = [
  { p: "src/lib/types.ts", d: "数据模型：Endpoint / Chain / BanRecord" },
  { p: "src/lib/engine.ts", d: "回退链 + 多 key 轮询 + 阶梯封禁核心" },
  { p: "src/lib/store.ts", d: "localStorage 持久化（可换任意 KV）" },
  { p: "src/lib/defaults.ts", d: "默认配置（导入后即变成你的配置）" },
  { p: "src/components/panels/", d: "六个管理面板，仅依赖上面的 lib" },
];

const STEPS = [
  { t: "读出配置", d: "把本页导出的 relaydeck.config.json 放到任意机器上，或直接改 defaults.ts。" },
  { t: "接上上游", d: "每个接入点只需 baseUrl + 多个 key，全部走 OpenAI 兼容 /chat/completions。" },
  { t: "按链回退", d: "nodes 顺序即优先级；节点失败计数达阈值即封禁，封禁中直接跳过。" },
  { t: "交给宿主", d: "宿主只认一个入口：runChain({ chain, endpoints, settings, bans, strikes, prompt }) → 文本。" },
];

function useSnippets(state: GatewayState) {
  const chain = state.chains[0];
  const endpoint = state.endpoints.find((ep) => ep.id === chain?.nodes[0]?.endpointId) ?? state.endpoints[0];
  const model = chain?.nodes[0]?.model ?? "gpt-4o-mini";
  const baseUrl = endpoint?.baseUrl ?? "https://api.openai.com/v1";
  const chainName = chain?.name ?? "chat-default";
  const chainJson = useMemo(() => JSON.stringify(chain ?? {}, null, 2), [chain]);

  return useMemo<Record<SnippetKey, string>>(
    () => ({
      curl: `# 直连（单节点，便于验证 key 是否可用）
curl -sS ${baseUrl.replace(/\/+$/, "")}/chat/completions \\
  -H "authorization: Bearer $OPENAI_API_KEY" \\
  -H "content-type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [{ "role": "user", "content": "ping" }]
  }'

# 走网关（自动回退 / 跳过封禁 / 多 key 轮询）
curl -sS http://127.0.0.1:8787/v1/chat \\
  -H "content-type: application/json" \\
  -d '{
    "chain": "${chainName}",
    "prompt": "ping",
    "simulate": false
  }'`,
      node: `import { runChain, applyRunResult } from "./src/lib/engine";
import { getState } from "./src/lib/store";

// 宿主只需要这一行入口；失败切模型、密钥轮询、阶梯封禁都在引擎内完成
const state = getState();
const chain = state.chains.find((c) => c.name === "${chainName}")!;

const result = await runChain({
  chain,
  endpoints: state.endpoints,
  settings: state.settings,
  bans: state.bans,
  strikes: state.strikes,
  prompt: "把这段日志归类",
  simulate: false,
  onAttempt: (a) => console.log("[hop]", a.status, a.model, a.keyLabel),
});

applyRunResult(state, chain, "把这段日志归类", result);
console.log(result.ok ? result.text : result.error);`,
      python: `import requests

# 网关暴露的 HTTP 入口（任意语言可用）
r = requests.post(
    "http://127.0.0.1:8787/v1/chat",
    json={"chain": "${chainName}", "prompt": "ping", "simulate": False},
    timeout=60,
)
data = r.json()
print(data.get("text") or data.get("error"))
for hop in data.get("attempts", []):
    print(hop["status"], hop["model"], hop.get("note", ""))`,
      engine: chainJson,
    }),
    [baseUrl, model, chainName, chainJson],
  );
}

export function HandoffPanel({ state, update }: HandoffPanelProps) {
  const { importState, clearRuntime } = useGateway();
  const [snippet, setSnippet] = useState<SnippetKey>("curl");
  const [draft, setDraft] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const snippets = useSnippets(state);
  const configJson = useMemo(() => JSON.stringify(state, null, 2), [state]);

  const stats = useMemo(() => {
    const keys = state.endpoints.reduce((s, ep) => s + ep.keys.length, 0);
    const nodes = state.chains.reduce((s, c) => s + c.nodes.length, 0);
    const bytes = new TextEncoder().encode(configJson).length;
    return { keys, nodes, bytes, kb: Math.max(0.1, bytes / 1024) };
  }, [state, configJson]);

  /** 敏感信息脱敏导出：key 只保留前 4 位 */
  const maskedJson = useMemo(() => {
    const copy: GatewayState = JSON.parse(JSON.stringify(state));
    copy.endpoints.forEach((ep) =>
      ep.keys.forEach((k) => {
        const s = k.secret.trim();
        k.secret = s.length > 6 ? `${s.slice(0, 4)}....masked` : s ? "masked" : "";
      }),
    );
    return JSON.stringify(copy, null, 2);
  }, [state]);

  const download = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleImport = (raw: string) => {
    const text = raw.trim();
    if (!text) {
      setFeedback({ ok: false, text: "请先粘贴配置 JSON" });
      return;
    }
    const result = importState(text);
    setFeedback({ ok: result.ok, text: result.message });
    if (result.ok) setDraft("");
  };

  const handleSnippetCopy = async () => {
    const text = snippets[snippet];
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 顶部：可移植性摘要 */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { k: "配置体积", v: `${stats.kb.toFixed(1)} KB`, d: `${stats.bytes} bytes · 单文件即可搬走` },
          { k: "接入点 / 密钥", v: `${state.endpoints.length} / ${stats.keys}`, d: "同一家 API 支持多 key 轮询" },
          { k: "链路节点", v: `${stats.nodes}`, d: `${state.chains.length} 条调用链` },
          { k: "运行时依赖", v: "0", d: "纯 TS，无数据库 / 无 Redis" },
        ].map((s) => (
          <div key={s.k} className="rounded-xl border border-line bg-panel/90 px-4 py-3">
            <div className="flex items-center justify-between">
              <SectionLabel>{s.k}</SectionLabel>
              <ShieldCheck className="size-3.5 text-lime/60" />
            </div>
            <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-fog">{s.v}</div>
            <div className="mt-1 text-[11px] text-dim">{s.d}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* 左列：导出 / 导入 */}
        <div className="space-y-5">
          <Panel
            title="导出配置"
            subtitle="整套 endpoints / chains / bans / settings，宿主导入后即可按原样回退"
            actions={
              <Pill tone="ok">
                <FileJson className="size-3" />
                config.json
              </Pill>
            }
          >
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btnPrimary} onClick={() => download(configJson, "relaydeck.config.json")}>
                  <ArrowDownToLine className="size-3.5" />
                  下载完整配置
                </button>
                <button
                  type="button"
                  className={btnGhost}
                  onClick={() => download(maskedJson, "relaydeck.config.masked.json")}
                >
                  <ShieldCheck className="size-3.5" />
                  导出脱敏版
                </button>
                <CopyButton value={configJson} label="复制 JSON" />
                <span className="ml-auto font-mono text-[10px] text-dim">{stats.kb.toFixed(1)} KB</span>
              </div>

              <div className="relative overflow-hidden rounded-lg border border-line bg-ink/80">
                <div className="flex items-center gap-2 border-b border-line px-3 py-1.5">
                  <Braces className="size-3 text-lime/60" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-dim">preview · 前 28 行</span>
                  <span className="ml-auto font-mono text-[10px] text-dim">{state.version ? `v${state.version}` : "v1"}</span>
                </div>
                <pre className="max-h-[260px] overflow-auto px-3 py-2 font-mono text-[11px] leading-relaxed text-fog/80">
                  {configJson.split("\n").slice(0, 28).join("\n")}
                </pre>
                <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-ink to-transparent" />
              </div>
            </div>
          </Panel>

          <Panel
            title="导入配置"
            subtitle="粘贴 JSON 或上传文件；导入后立即覆盖当前运行时配置"
            actions={
              <Pill tone="warn">
                <AlertTriangle className="size-3" />
                覆盖当前
              </Pill>
            }
          >
            <div className="space-y-3 p-4">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                spellCheck={false}
                placeholder={`{\n  "version": 1,\n  "endpoints": [...],\n  "chains": [...],\n  "settings": { ... }\n}`}
                className={cn(inputCls, "h-[132px] resize-y font-mono text-[11px] leading-relaxed")}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={btnPrimary} onClick={() => handleImport(draft)}>
                  <Upload className="size-3.5" />
                  校验并导入
                </button>
                <label className={cn(btnGhost, "cursor-pointer")}>
                  <ArrowUpFromLine className="size-3.5" />
                  选择 .json 文件
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => handleImport(String(reader.result ?? ""));
                      reader.readAsText(file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {draft.trim() && (
                  <button type="button" className={btnGhost} onClick={() => setDraft("")}>
                    <Trash2 className="size-3.5" />
                    清空
                  </button>
                )}
              </div>
              {feedback && (
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-md border px-3 py-2 text-[11px]",
                    feedback.ok
                      ? "border-lime/30 bg-lime/10 text-lime"
                      : "border-rose/30 bg-rose/10 text-rose",
                  )}
                >
                  {feedback.ok ? <Check className="mt-px size-3.5 shrink-0" /> : <AlertTriangle className="mt-px size-3.5 shrink-0" />}
                  <span className="leading-relaxed">{feedback.text}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
                <p className="text-[10px] leading-relaxed text-dim">
                  迁移前建议先清空运行时数据，避免把旧机器的封禁记录与失败计数一起搬走。
                </p>
                <button
                  type="button"
                  className={cn(btnDanger, "shrink-0")}
                  onClick={() => {
                    clearRuntime();
                    setFeedback({ ok: true, text: "运行时数据已清空：封禁、日志、密钥统计全部归零" });
                  }}
                >
                  <HardDriveDownload className="size-3.5" />
                  清空运行时
                </button>
              </div>
            </div>
          </Panel>
        </div>

        {/* 右列：接入示例 + 部署说明 */}
        <div className="space-y-5">
          <Panel
            title="宿主接入"
            subtitle="四种接法，选一种贴进你的项目"
            actions={
              <span className="font-mono text-[10px] text-dim">{SNIPPETS.find((s) => s.key === snippet)?.lang}</span>
            }
          >
            <div className="space-y-3 p-4">
              <div className="flex gap-1 rounded-md border border-line bg-ink/60 p-1">
                {SNIPPETS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setSnippet(s.key)}
                    className={cn(
                      "flex-1 rounded px-2 py-1 text-[11px] transition-colors duration-200",
                      snippet === s.key
                        ? "bg-white/[0.07] text-fog"
                        : "text-dim hover:bg-white/[0.03] hover:text-fog/80",
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="relative overflow-hidden rounded-lg border border-line bg-ink/85">
                <button
                  type="button"
                  onClick={handleSnippetCopy}
                  className="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded border border-line bg-panel/90 px-1.5 py-1 text-[10px] text-dim transition-colors hover:text-lime"
                >
                  {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                  {copied ? "已复制" : "复制"}
                </button>
                <pre className="max-h-[300px] overflow-auto px-3 py-3 pr-16 font-mono text-[11px] leading-relaxed text-fog/85">
                  {snippets[snippet]}
                </pre>
              </div>
              <div className="grid gap-2 rounded-lg border border-line bg-white/[0.02] p-3 sm:grid-cols-2">
                <div>
                  <SectionLabel>调用链</SectionLabel>
                  <div className="mt-1 font-mono text-xs text-fog">{state.chains[0]?.name ?? "—"}</div>
                </div>
                <div>
                  <SectionLabel>首选模型</SectionLabel>
                  <div className="mt-1 truncate font-mono text-xs text-fog">{state.chains[0]?.nodes[0]?.model ?? "—"}</div>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="迁移清单" subtitle="任何 agent 读完这五个文件即可上手">
            <div className="divide-y divide-line">
              {FILE_TREE.map((f) => (
                <div key={f.p} className="flex items-start gap-2.5 px-4 py-2.5">
                  <FolderTree className="mt-0.5 size-3.5 shrink-0 text-lime/50" />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[11px] text-fog/85">{f.p}</div>
                    <div className="mt-0.5 text-[10px] leading-relaxed text-dim">{f.d}</div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="四步跑起来" subtitle="无数据库、无外部依赖、单进程即可">
            <ol className="space-y-3 p-4">
              {STEPS.map((s, i) => (
                <li key={s.t} className="flex gap-2.5">
                  <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border border-lime/30 bg-lime/10 font-mono text-[10px] text-lime">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-fog/90">{s.t}</div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-dim">{s.d}</div>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {/* 底部：可移植性对照 */}
      <Panel title="可移植性对照" subtitle="相比重量级网关，刻意砍掉的依赖">
        <div className="grid gap-0 divide-line sm:grid-cols-2 sm:divide-x xl:grid-cols-4">
          {[
            { icon: Database, k: "存储", was: "Postgres / Redis", now: "单文件 JSON + localStorage" },
            { icon: Server, k: "部署", was: "Docker + 负载均衡", now: "任意静态托管或单进程" },
            { icon: Braces, k: "配置", was: "环境变量 + YAML", now: "一个可导出的 JSON" },
            { icon: ShieldCheck, k: "封禁", was: "外部监控组件", now: "引擎内置阶梯封禁" },
          ].map((row) => (
            <div key={row.k} className="px-4 py-3.5">
              <div className="flex items-center gap-2">
                <row.icon className="size-3.5 text-cyan/70" />
                <SectionLabel>{row.k}</SectionLabel>
              </div>
              <div className="mt-2 space-y-1 font-mono text-[11px]">
                <div className="text-dim line-through decoration-rose/50">{row.was}</div>
                <div className="text-fog/90">{row.now}</div>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="当前配置健康度" subtitle="导入前自检：没有密钥或调用链为空会直接导致回退失败">
        <div className="grid gap-4 p-4 sm:grid-cols-3">
          {[
            {
              k: "密钥填充率",
              v: (() => {
                const all = state.endpoints.flatMap((ep) => ep.keys);
                const filled = all.filter((k) => k.secret.trim() && k.enabled).length;
                return all.length ? Math.round((filled / all.length) * 100) : 0;
              })(),
              hint: "已启用且填写密钥的比例",
            },
            {
              k: "链路可用节点",
              v: (() => {
                const nodes = state.chains.flatMap((c) => c.nodes).filter((n) => n.enabled);
                return nodes.length ? clamp(Math.round((nodes.length / Math.max(1, state.chains.flatMap((c) => c.nodes).length)) * 100), 0, 100) : 0;
              })(),
              hint: "启用状态的节点占比",
            },
            {
              k: "多 key 线路",
              v: (() => {
                const ep = state.endpoints.filter((e) => e.keys.filter((k) => k.enabled).length >= 2).length;
                return state.endpoints.length ? Math.round((ep / state.endpoints.length) * 100) : 0;
              })(),
              hint: "具备轮询能力的接入点占比",
            },
          ].map((m) => (
            <div key={m.k} className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[11px] text-dim">{m.k}</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-fog">{m.v}%</span>
              </div>
              <Meter value={m.v} tone={m.v >= 80 ? "ok" : m.v >= 50 ? "warn" : "bad"} />
              <div className="text-[10px] text-dim/70">{m.hint}</div>
            </div>
          ))}
        </div>
        {state.endpoints.every((ep) => ep.keys.every((k) => !k.secret.trim())) && (
          <div className="px-4 pb-4">
            <Empty
              title="还没有可用的密钥"
              hint="导出配置前先到「接入点」页填入真实 key，否则宿主调用会全部返回 401。"
              action={
                <button type="button" className={btnGhost} onClick={() => setSnippet("engine")}>
                  <Braces className="size-3.5" />
                  查看链路结构
                </button>
              }
            />
          </div>
        )}
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white/[0.02] px-4 py-3">
        <div className="flex items-center gap-2 text-[11px] text-dim">
          <FileJson className="size-3.5 text-lime/60" />
          {BRAND.name} 配置可整文件迁移；换机器后导入即可继续按原链回退。
        </div>
        <button type="button" className={btnGhost} onClick={() => update((d) => { d.version = (d.version || 1) + 1; })}>
          <ArrowUpFromLine className="size-3.5" />
          标记配置版本 +1
        </button>
      </div>
    </div>
  );
}
