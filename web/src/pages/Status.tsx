import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { page, panel } from "../ui";
import { PageHeader, StatusDot } from "../components/Page";

// One tile per part of the system. The health check is public, so it reports on the server
// owner's model setup; a workspace's own choices are on the Settings page.

function Tile({ label, value, ok }: { label: string; value: string; ok: boolean | null }) {
  return (
    <div className={`${panel} px-4 py-3`}>
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="mt-2 truncate font-mono text-sm" title={value}>
        <StatusDot status={ok === null ? "checking" : ok ? "ready" : "failed"}>{value}</StatusDot>
      </p>
    </div>
  );
}

export function Status() {
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const h = health.data;
  const known = (v: string | undefined) => (h ? Boolean(v) : null);
  return (
    <div className={`${page} max-w-4xl`}>
      <PageHeader title="System status" description="Database and model connections on this server." />
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile label="Overall" value={h?.status ?? "checking"} ok={h ? h.status === "ok" : null} />
        <Tile label="Database" value={h?.db ?? "checking"} ok={h ? h.db === "ok" : null} />
        <Tile label="Chat model" value={h?.models.chat ?? "not configured"} ok={known(h?.models.chat)} />
        <Tile label="Embeddings" value={h?.models.embed ?? "not configured"} ok={known(h?.models.embed)} />
      </div>
      {h?.models.error && (
        <p className="rounded-ctl border border-warn/30 bg-warn/10 px-3 py-2 text-warn">{h.models.error}</p>
      )}
    </div>
  );
}
