import { type ReactNode } from "react";
import { type EmbedPick, type ModelPick, type RerankPick, type SettingsData } from "../../api";
import { button, field, panel } from "../../ui";
import { ModelSelect } from "../ModelSelect";
import { SectionHeader } from "../SectionHeader";
import { sectionFor } from "./sections";

// Which model does each job: the judge and Q&A, the figure reader, the reranker and the embeddings.
// One row per job, with the provider on the left and the model beside it. A change here applies to
// the next scan, question or upload, once Save choices is pressed. Switching the embedding model
// means every chunk is embedded again, so that row warns about it and the page offers the button.

const ROW = "grid items-start gap-x-4 gap-y-2 border-t border-border px-4 py-3 first:border-t-0 md:grid-cols-[15rem_13rem_minmax(0,1fr)]";

function Notice({ children }: { children: ReactNode }) {
  return <p className="rounded-ctl border border-warn/40 bg-surface-2 px-3 py-2">{children}</p>;
}

function JobLabel({ title, note }: { title: string; note: string }) {
  return (
    <div>
      <p className="font-medium">{title}</p>
      <p className="text-muted">{note}</p>
    </div>
  );
}

function ChatRow({
  label,
  note,
  job,
  value,
  onChange,
}: {
  label: string;
  note: string;
  job: "chat" | "vision";
  value: ModelPick;
  onChange: (v: ModelPick) => void;
}) {
  const needsAddress = value.provider === "openai_compatible" || value.provider === "ollama";
  return (
    <div className={ROW}>
      <JobLabel title={label} note={note} />
      <select
        className={field}
        value={value.provider}
        aria-label={`${label} provider`}
        onChange={(e) => onChange({ ...value, provider: e.target.value as ModelPick["provider"] })}
      >
        <option value="openai">OpenAI</option>
        <option value="anthropic">Anthropic</option>
        <option value="bedrock">Amazon Bedrock</option>
        <option value="openai_compatible">Server that speaks the OpenAI format</option>
        <option value="ollama">Ollama (local)</option>
      </select>
      <div className="space-y-2">
        <ModelSelect
          provider={value.provider}
          job={job}
          baseUrl={value.base_url}
          value={value.model}
          label={label}
          onChange={(model) => onChange({ ...value, model })}
        />
        {needsAddress && (
          <input
            className={field}
            value={value.base_url ?? ""}
            aria-label={`${label} server address`}
            placeholder="Server address, for example http://host:8000/v1"
            onChange={(e) => onChange({ ...value, base_url: e.target.value || null })}
          />
        )}
      </div>
    </div>
  );
}

export function ModelsTab({
  s,
  chat,
  vision,
  rerank,
  embed,
  setChat,
  setVision,
  setRerank,
  setEmbed,
  embedChanged,
  reindex,
}: {
  s: SettingsData;
  chat: ModelPick;
  vision: ModelPick;
  rerank: RerankPick;
  embed: EmbedPick;
  setChat: (v: ModelPick) => void;
  setVision: (v: ModelPick) => void;
  setRerank: (v: RerankPick) => void;
  setEmbed: (v: EmbedPick) => void;
  embedChanged: boolean;
  reindex: { run: () => void; pending: boolean; error: string | null };
}) {
  const head = sectionFor("models");
  const embedNeedsAddress = embed.provider === "openai_compatible" || embed.provider === "ollama";
  return (
    <section aria-label="Models" className="space-y-3">
      <SectionHeader icon={head.icon} tint={head.tone} title={head.title} description={head.description} />
      {!s.allow_cloud && <Notice>Cloud providers are switched off by egress.allow_cloud in models.yaml.</Notice>}
      <div className={panel}>
        <ChatRow label="Main AI model" note="Judges pairs of clauses and answers questions." job="chat" value={chat} onChange={setChat} />
        <ChatRow label="Image reader" note="Reads charts, tables and scanned pages." job="vision" value={vision} onChange={setVision} />

        <div className={ROW}>
          <JobLabel title="Relevance sorter" note="Puts the most related clauses first." />
          <select
            className={field}
            value={rerank.provider}
            aria-label="Reranker"
            onChange={(e) => setRerank({ provider: e.target.value as RerankPick["provider"], model: null })}
          >
            <option value="local">Local, runs here</option>
            <option value="llm">Chat model</option>
            <option value="cohere">Cohere</option>
          </select>
          <p className="text-muted">
            {rerank.provider === "cohere"
              ? "Cohere receives the text of each chunk it ranks."
              : rerank.provider === "llm"
                ? "Uses the judge model, so it adds one model call per chunk."
                : "Nothing leaves this machine. Keeps a small model in memory."}
          </p>
        </div>

        <div className={ROW}>
          <JobLabel title="Search index" note="Lets search match meaning, not only exact words." />
          <select
            className={field}
            value={embed.provider}
            aria-label="Embeddings provider"
            onChange={(e) => setEmbed({ provider: e.target.value as EmbedPick["provider"], model: "", base_url: null })}
          >
            <option value="openai">OpenAI</option>
            <option value="openai_compatible">Server that speaks the OpenAI format</option>
            <option value="ollama">Ollama (local)</option>
          </select>
          <div className="space-y-2">
            <ModelSelect
              provider={embed.provider}
              job="embed"
              baseUrl={embed.base_url}
              value={embed.model}
              label="Embeddings"
              onChange={(model) => setEmbed({ ...embed, model })}
            />
            {embedNeedsAddress && (
              <input
                className={field}
                value={embed.base_url ?? ""}
                aria-label="Embeddings server address"
                placeholder="Server address, for example http://host:8000/v1"
                onChange={(e) => setEmbed({ ...embed, base_url: e.target.value || null })}
              />
            )}
            {embedChanged && (
              <Notice>
                Saving a new embedding model embeds every chunk again. All policy text is sent to the provider, it costs
                money, and search is unreliable until it finishes.
              </Notice>
            )}
            <details className="text-muted">
              <summary className="cursor-pointer hover:text-text">About embedding models</summary>
              <p className="mt-1">
                Vectors are {s.embed.dims} numbers long, fixed by the database. text-embedding-3-small is the default and
                is cheap. text-embedding-3-large reads wording more finely and costs more per chunk; it is asked for{" "}
                {s.embed.dims} numbers so nothing in the database changes. A model on Ollama must be pulled first, and it
                must give {s.embed.dims} numbers or it is refused.
              </p>
            </details>
          </div>
        </div>

        {s.embed_stale > 0 && !embedChanged && (
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-4 py-3">
            <Notice>
              {s.embed_stale.toLocaleString()} chunks were embedded with another model. Search mixes the two until they
              are embedded again.
            </Notice>
            <button className={button} disabled={reindex.pending} onClick={reindex.run}>
              {reindex.pending ? "Queuing" : "Embed all documents again"}
            </button>
            {reindex.error && <span className="text-danger">{reindex.error}</span>}
          </div>
        )}
      </div>
    </section>
  );
}
