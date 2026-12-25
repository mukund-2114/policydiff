import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { button, page, panel } from "../ui";
import { PageHeader, Skeleton, StatusDot } from "../components/Page";

// One tile per part of the system. The health check is public, so it reports on the server
// owner's model setup; a workspace's own choices are on the Settings page.

const PROVIDER: Record<string, string> = {
  openai: "OpenAI",
  openai_compatible: "OpenAI format server",
  anthropic: "Anthropic",
  bedrock: "AWS Bedrock",
  ollama: "Ollama",
  local: "Built in",
};

// "openai:gpt-5-mini" -> ["OpenAI", "gpt-5-mini"]
function model(v?: string): [string, string] | null {
  if (!v) return null;
  const [p, ...rest] = v.split(":");
  return [PROVIDER[p] ?? p, rest.join(":")];
}

function Tile({ label, ok, value, mono }: { label: string; ok: boolean; value: string; mono?: string }) {
  return (
    <div className={`${panel} px-4 py-3`}>
      <p className="caption-4 text-muted">{label}</p>
      <p className={`mt-2 ${ok ? "" : "text-danger"}`}>
        <StatusDot status={ok ? "ready" : "failed"}>{value}</StatusDot>
      </p>
      {mono && (
        <p className="mt-1 truncate font-mono text-xs text-muted" title={mono}>
          {mono}
        </p>
      )}
    </div>
  );
}

export function Status() {
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const h = health.data;
  const chat = model(h?.models.chat);
  const embed = model(h?.models.embed);
  const overall = { ok: "Working", degraded: "Partly working", down: "Down" } as const;

  return (
    <div className={`${page} max-w-4xl`}>
      <PageHeader
        title="System status"
        description="Database and model connections on this server."
        actions={
          <button className={button} disabled={health.isFetching} onClick={() => health.refetch()}>
            Check again
          </button>
        }
      />
      {health.isError && (
        <p className="rounded-card border border-danger/40 px-4 py-3 text-danger">
          The server did not answer. It may be restarting; check again in a moment.
        </p>
      )}
      {!h && !health.isError && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      )}
      {h && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Tile label="Overall" ok={h.status === "ok"} value={overall[h.status] ?? h.status} />
          <Tile
            label="Database"
            ok={h.db === "ok" && h.pgvector === "ok"}
            value={h.db === "ok" ? (h.pgvector === "ok" ? "Connected" : "Connected, search extension missing") : "Not reachable"}
          />
          <Tile label="Main AI model" ok={Boolean(chat)} value={chat?.[0] ?? "Not set up"} mono={chat?.[1]} />
          <Tile label="Search index model" ok={Boolean(embed)} value={embed?.[0] ?? "Not set up"} mono={embed?.[1]} />
        </div>
      )}
      {h?.models.error && (
        <p className="rounded-card border border-warn/40 px-4 py-3 text-warn">{h.models.error}</p>
      )}
    </div>
  );
}
