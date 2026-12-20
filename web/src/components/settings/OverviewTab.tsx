import { type PipelineParam, type SettingsData } from "../../api";
import { Icon, type IconName } from "../Icon";
import { panel } from "../../ui";
import { PRESETS, matchPreset, presetValues } from "./presets";

// The first Settings tab, written for someone who runs the team, not the search code. It explains
// a scan in four steps, offers three levels of thoroughness instead of fifteen numbers, and lists
// which model does each job and whether it has a key. Everything technical is one click away on
// the other tabs.

const PROVIDER: Record<string, string> = {
  openai: "OpenAI",
  openai_compatible: "Server that speaks the OpenAI format",
  anthropic: "Anthropic",
  bedrock: "AWS Bedrock",
  ollama: "Ollama on your server",
  local: "Built in",
  llm: "Main AI model",
  cohere: "Cohere",
};

const FLOW: { icon: IconName; title: string; text: string }[] = [
  { icon: "split", title: "Read", text: "Each PDF is cut into clauses, one rule each." },
  { icon: "search", title: "Search", text: "For every clause, find clauses on the same topic in your other policies." },
  { icon: "sliders", title: "Shortlist", text: "Keep the closest few. Dropping the rest keeps the cost down." },
  { icon: "findings", title: "Judge", text: "The main AI model reads each pair and says if they contradict, quoting both." },
];

function KeyState({ provider, keys }: { provider: string; keys: SettingsData["keys"] }) {
  if (provider === "ollama" || provider === "local" || provider === "llm")
    return <span className="text-xs text-muted">No key needed</span>;
  const k = keys[provider];
  if (!k) return <span className="text-xs text-muted">Set up on the server</span>; // Bedrock, own servers
  if (k.set)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-ok">
        <Icon name="check" size={12} />
        {k.source === "env" ? "Key from the server" : "Key saved"}
      </span>
    );
  return <span className="text-xs font-medium text-danger">No key yet</span>;
}

export function OverviewTab({
  s,
  values,
  params,
  onPick,
  goTo,
}: {
  s: SettingsData;
  values: Record<string, number | string>;
  params: PipelineParam[];
  onPick: (values: Record<string, number | string>) => void;
  goTo: (tab: string) => void;
}) {
  const current = matchPreset(values, params);
  const setup: { job: string; does: string; provider: string; model: string | null }[] = [
    { job: "Main AI model", does: "Judges pairs and answers questions", provider: s.chat.provider, model: s.chat.model },
    { job: "Image reader", does: "Reads charts, tables and scanned pages", provider: s.vision.provider, model: s.vision.model },
    { job: "Search index", does: "Lets search match meaning, not only words", provider: s.embed.provider, model: s.embed.model },
    { job: "Relevance sorter", does: "Puts the most related clauses first", provider: s.rerank.provider, model: s.rerank.model },
  ];

  return (
    <div className="space-y-8">
      <section aria-label="How a scan works">
        <h2 className="text-base font-semibold">How a scan works</h2>
        <ol className="mt-3 grid gap-3 md:grid-cols-4">
          {FLOW.map((f, i) => (
            <li key={f.title} className={`${panel} relative p-4`}>
              <div className="flex items-center gap-2">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent">
                  {i + 1}
                </span>
                <span className="font-semibold">{f.title}</span>
                <span className="ml-auto text-subtle">
                  <Icon name={f.icon} size={15} />
                </span>
              </div>
              <p className="mt-2 text-sm text-muted">{f.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="How thorough">
        <h2 className="text-base font-semibold">How thorough should scans be?</h2>
        <p className="mt-0.5 text-muted">Sets steps 2 and 3. More thorough finds more and costs more. Save choices to apply.</p>
        <div role="radiogroup" aria-label="Thoroughness" className="mt-3 grid gap-3 md:grid-cols-3">
          {PRESETS.map((p) => {
            const on = current === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onPick(presetValues(p, params))}
                className={`flex flex-col items-stretch justify-start rounded-card border p-4 text-left transition-colors duration-200 ${
                  on ? "border-accent bg-accent-soft ring-1 ring-accent" : "border-border bg-surface hover:border-border-strong"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`inline-flex size-4 items-center justify-center rounded-full border ${
                      on ? "border-accent bg-accent" : "border-border-strong bg-surface"
                    }`}
                  >
                    {on && <span className="size-1.5 rounded-full bg-accent-text" />}
                  </span>
                  <span className="font-semibold">{p.label}</span>
                  {p.id === "balanced" && <span className="ml-auto text-xs text-muted">Default</span>}
                </span>
                <span className="mt-2 block text-sm">{p.summary}</span>
                <span className="mt-1 block text-xs text-muted">{p.checks}</span>
              </button>
            );
          })}
        </div>
        {current === null && (
          <p className="mt-3 text-sm text-muted">
            Custom: the numbers were set by hand under{" "}
            <button className="font-medium text-accent hover:underline" onClick={() => goTo("advanced")}>
              Advanced
            </button>
            . Picking a level replaces them.
          </p>
        )}
      </section>

      <section aria-label="Your setup">
        <div className="flex items-baseline gap-3">
          <h2 className="text-base font-semibold">Your setup</h2>
          <button className="text-sm font-medium text-accent hover:underline" onClick={() => goTo("models")}>
            Change models
          </button>
          <button className="text-sm font-medium text-accent hover:underline" onClick={() => goTo("keys")}>
            Add a key
          </button>
        </div>
        <div className={`${panel} mt-3 divide-y divide-border`}>
          {setup.map((r) => (
            <div key={r.job} className="grid items-center gap-x-4 gap-y-0.5 px-4 py-3 sm:grid-cols-[13rem_1fr_auto]">
              <div>
                <p className="font-medium">{r.job}</p>
                <p className="text-xs text-muted">{r.does}</p>
              </div>
              <p className="min-w-0 truncate">
                {PROVIDER[r.provider] ?? r.provider}
                {r.model && <span className="ml-2 font-mono text-xs text-muted">{r.model}</span>}
              </p>
              <KeyState provider={r.provider} keys={s.keys} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
