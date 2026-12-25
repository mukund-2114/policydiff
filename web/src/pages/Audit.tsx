import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { button, fieldBase, page as pageLayout, td, th, tr } from "../ui";
import { Card, EmptyState, PageHeader, Skeleton } from "../components/Page";

// The audit log, newest first. It records who did what: sign in, upload, scan, decisions on
// findings, settings changes and questions asked. Details hold names, ids and counts only, never
// keys or document text. Export CSV downloads the whole log for the chosen action.

// Every action the api records (grep `audit(` in api/app), with a plain name for the filter and
// the table. An action missing here still shows, under its raw name.
const ACTIONS: Record<string, string> = {
  login: "Signed in",
  login_failed: "Sign in failed",
  signup: "Created an account",
  bootstrap_admin: "First admin created",
  profile_change: "Changed their name",
  password_change: "Changed their password",
  workspace_rename: "Renamed the workspace",
  document_upload: "Uploaded a document",
  document_delete: "Deleted a document",
  bucket_sync: "Imported from a bucket",
  source_change: "Changed a bucket source",
  source_remove: "Removed a bucket source",
  scan_start: "Started a scan",
  scan_finish: "Scan finished",
  finding_update: "Decided on a finding",
  ask: "Asked a question",
  settings_change: "Changed settings",
  settings_preview: "Tried settings",
  settings_reset: "Reset settings",
  reindex_start: "Started indexing again",
};

const PAGE = 100;
// Columns that only show from the sm breakpoint up; on a phone they fold under the action.
const wide = "hidden sm:table-cell";

export function Audit() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const log = useQuery({
    queryKey: ["audit", action, page],
    queryFn: () => api.audit(action, PAGE, page * PAGE),
  });
  const rows = log.data ?? [];
  const csv = `/api/audit.csv${action ? `?action=${encodeURIComponent(action)}` : ""}`;
  // The api sends ISO times with their offset; show them in the reader's own time zone.
  const when = (at: string) =>
    new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const detail = (e: (typeof rows)[number]) =>
    [e.target, e.detail ? JSON.stringify(e.detail) : null].filter(Boolean).join(" ");

  return (
    <div className={pageLayout}>
      <PageHeader
        title="Audit log"
        description="Every sign in, upload, scan and decision in this workspace."
        actions={
          <a className={button} href={csv}>
            Export CSV
          </a>
        }
      />
      <Card
        title="Events"
        description={`Page ${page + 1}, newest first, in your time zone.`}
        icon="audit"
        tint="slate"
        flush
        actions={
          <select
            className={`${fieldBase} w-full sm:w-56`}
            value={action}
            aria-label="Filter by action"
            onChange={(e) => (setAction(e.target.value), setPage(0))}
          >
            <option value="">All actions</option>
            {Object.entries(ACTIONS).map(([a, label]) => (
              <option key={a} value={a}>
                {label}
              </option>
            ))}
          </select>
        }
      >
        {log.isError && <p className="px-4 py-3 text-danger">Only an admin can open the audit log.</p>}
        {log.isPending && (
          <div className="space-y-2 p-4">
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
            <Skeleton className="h-8" />
          </div>
        )}
        {log.isSuccess && rows.length === 0 && (
          <EmptyState icon="audit" title="No events" description="Nothing matches this filter yet." />
        )}
        {rows.length > 0 && (
          <table className="w-full table-fixed">
            <thead className="border-b border-border">
              <tr>
                <th className={`${th} ${wide} w-44`}>Time</th>
                <th className={`${th} ${wide} w-48`}>Who</th>
                <th className={th}>Action</th>
                <th className={`${th} ${wide}`}>Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={tr}>
                  <td className={`${td} ${wide} text-xs text-muted tabular`}>{when(e.at)}</td>
                  <td className={`${td} ${wide} truncate`} title={e.user ?? "system"}>
                    {e.user ?? "system"}
                  </td>
                  <td className={td}>
                    <span className="font-medium">{ACTIONS[e.action] ?? e.action}</span>
                    <p className="text-xs text-muted sm:hidden">
                      {when(e.at)} · {e.user ?? "system"}
                    </p>
                    <p className="break-all font-mono text-xs text-muted sm:hidden">{detail(e)}</p>
                  </td>
                  <td className={`${td} ${wide} break-all font-mono text-xs text-muted`}>{detail(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <div className="flex gap-2">
        <button className={button} disabled={page === 0} onClick={() => setPage(page - 1)}>
          Newer
        </button>
        <button className={button} disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>
          Older
        </button>
      </div>
    </div>
  );
}
