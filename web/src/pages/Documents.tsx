import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, api, type User } from "../api";
import { compareHref, go } from "../router";
import { Card, EmptyState, PageHeader, StatTile, StatusDot } from "../components/Page";
import { toast } from "sonner";
import { Icon } from "../components/Icon";
import { PageGuide } from "../components/PageGuide";
import { button, dangerLink, field, page, primary, td, th, tr } from "../ui";

const ACTIVE = ["queued", "parsing", "parsed", "chunking", "chunked", "embedding"];

function UploadForm({ collections, onDone }: { collections: string[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const upload = useMutation({
    mutationFn: (form: FormData) => api.upload(form),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      if (res.duplicate) toast.info("Already in the library");
      else toast.success("Uploaded", { description: "Reading and indexing it now." });
      if (!res.duplicate) {
        onDone();
        go(`#/documents/${res.version.id}`); // open it, so the steps can be watched as they run
      }
    },
  });

  return (
    <Card title="Upload a policy" icon="upload" tint="indigo" description="PDF, up to 25 MB">
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        if (!form.get("effective_from")) form.delete("effective_from"); // an empty date is not a date
        upload.mutate(form);
      }}
    >
      <label className="space-y-1 sm:col-span-2">
        <span className="font-medium">PDF file</span>
        <input
          className={field}
          type="file"
          name="file"
          accept="application/pdf"
          required
          onChange={(e) => {
            const name = e.target.files?.[0]?.name.replace(/\.pdf$/i, "") ?? "";
            if (!title) setTitle(name);
          }}
        />
      </label>
      <label className="space-y-1">
        <span className="font-medium">Title</span>
        <input className={field} name="title" required value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="font-medium">Collection</span>
        <input className={field} name="collection" defaultValue="General" list="collections" required />
        <datalist id="collections">
          {collections.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      <label className="space-y-1">
        <span className="font-medium">Version label</span>
        <input className={field} name="version_label" defaultValue="1.0" required />
      </label>
      <label className="space-y-1">
        <span className="font-medium">Effective from</span>
        <input className={field} name="effective_from" type="date" />
      </label>
      <label className="space-y-1">
        <span className="font-medium">Owner team</span>
        <input className={field} name="owner_team" />
      </label>
      <div className="flex items-end gap-2 sm:col-span-2">
        <button className={primary} disabled={upload.isPending}>
          <Icon name="upload" />
          {upload.isPending ? "Uploading" : "Upload"}
        </button>
        <button type="button" className={button} onClick={onDone}>
          Cancel
        </button>
      </div>
      {upload.isError && (
        <p role="alert" className="text-danger sm:col-span-2">
          {upload.error instanceof ApiError ? upload.error.message : "Upload failed."}
        </p>
      )}
      {upload.data?.duplicate && (
        <p className="text-muted sm:col-span-2">
          This file is already in the library as {upload.data.version.title} v{upload.data.version.version_label}.
        </p>
      )}
    </form>
    </Card>
  );
}

// Table cells that only show from the sm breakpoint up.
const wide = "hidden sm:table-cell";

export function Documents({ user }: { user: User }) {
  const [showUpload, setShowUpload] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const docs = useQuery({
    queryKey: ["documents"],
    queryFn: api.documents,
    // Keep checking while anything is still being processed, so the status updates by itself.
    refetchInterval: (q) => (q.state.data?.some((d) => ACTIVE.includes(d.status)) ? 1500 : false),
  });

  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => api.remove(id),
    onSuccess: (_, id) => {
      setSelected((s) => s.filter((x) => x !== id));
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success("Document deleted");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const rows = docs.data ?? [];
  const canUpload = user.role === "admin" || user.role === "reviewer";
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));

  const uploadButton = canUpload && (
    <button className={primary} onClick={() => setShowUpload(true)}>
      <Icon name="plus" />
      Upload PDF
    </button>
  );
  const ready = rows.filter((d) => d.status === "ready").length;
  const working = rows.filter((d) => ACTIVE.includes(d.status)).length;
  const failed = rows.filter((d) => d.status === "failed").length;

  return (
    <div className={page}>
      <PageHeader
        title="Documents"
        description="Your policy library."
        actions={
          <>
            <button
              className={button}
              disabled={selected.length !== 2}
              onClick={() => go(compareHref(selected[0], selected[1]))}
            >
              <Icon name="compare" />
              Compare{selected.length ? ` (${selected.length}/2)` : ""}
            </button>
            {uploadButton}
          </>
        }
      />
      <PageGuide
        id="documents"
        purpose="Every policy you want checked lives here."
        steps={[
          "Upload a PDF. It is read and indexed by itself.",
          "Open a document and press Scan for conflicts.",
          "Tick two documents and press Compare to read them side by side.",
        ]}
      />
      {remove.isError && (
        <p role="alert" className="text-danger">
          {(remove.error as Error).message}
        </p>
      )}

      {rows.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Documents" value={new Set(rows.map((r) => r.document_id)).size} hint={`${rows.length} versions`} />
          <StatTile label="Ready to search" value={ready} accent="ok" />
          <StatTile label="Processing" value={working} accent={working ? "warn" : undefined} />
          <StatTile label="Failed" value={failed} accent={failed ? "danger" : undefined} />
        </div>
      )}

      {showUpload && (
        <UploadForm collections={[...new Set(rows.map((r) => r.collection))]} onDone={() => setShowUpload(false)} />
      )}

      <Card
        title="Library"
        icon="documents"
        tint="sky"
        description={docs.isSuccess ? `${rows.length} versions, ${ready} ready to search` : undefined}
        flush
      >
        {docs.isSuccess && rows.length === 0 ? (
          <EmptyState
            title="No documents yet"
            description="Upload a policy PDF. It is read, cut into clauses and indexed for search."
            action={uploadButton}
          />
        ) : (
        <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead className="border-b border-border">
            <tr>
              <th className={`${th} w-10`} />
              <th className={th}>Title</th>
              {/* On a phone these four columns fold into one line under the title. */}
              <th className={`${th} ${wide}`}>Collection</th>
              <th className={`${th} ${wide}`}>Version</th>
              <th className={`${th} ${wide}`}>Effective</th>
              <th className={`${th} ${wide}`}>Pages</th>
              <th className={th}>Status</th>
              {user.role === "admin" && <th className={th}></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id} className={`${tr} ${selected.includes(d.id) ? "bg-accent-soft/50" : ""}`}>
                <td className={td}>
                  <input
                    type="checkbox"
                    className="size-4 accent-accent"
                    aria-label={`Select ${d.title}`}
                    checked={selected.includes(d.id)}
                    onChange={() => toggle(d.id)}
                  />
                </td>
                <td className={td}>
                  <a className="font-medium text-text hover:text-accent hover:underline" href={`#/documents/${d.id}`}>
                    {d.title}
                  </a>
                  <p className="text-xs text-muted sm:hidden">
                    {d.collection} · v{d.version_label}
                    {d.effective_from ? ` · ${d.effective_from}` : ""}
                  </p>
                </td>
                <td className={`${td} ${wide}`}>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted ring-1 ring-border">
                    {d.collection}
                  </span>
                </td>
                <td className={`${td} ${wide} font-mono tabular`}>{d.version_label}</td>
                <td className={`${td} ${wide} font-mono tabular text-muted`}>{d.effective_from ?? ""}</td>
                <td className={`${td} ${wide} font-mono tabular text-muted`}>{d.pages ?? ""}</td>
                <td className={`${td} ${d.status === "failed" ? "text-danger" : d.status === "superseded" ? "text-muted" : ""}`}>
                  <StatusDot status={d.status}>
                    {d.status}
                    {d.status === "superseded" && d.effective_to ? ` on ${d.effective_to}` : ""}
                    {d.failed_stage ? ` (${d.failed_stage})` : ""}
                  </StatusDot>
                </td>
                {user.role === "admin" && (
                  <td className={`${td} text-right`}>
                    <button
                      className={dangerLink}
                      disabled={remove.isPending}
                      onClick={() => window.confirm(`Delete ${d.title} v${d.version_label}? This removes its file, chunks and findings.`) && remove.mutate(d.id)}
                    >
                      Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        )}
      </Card>
    </div>
  );
}
