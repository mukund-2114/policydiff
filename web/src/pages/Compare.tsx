import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { compareHref, go, useRoute } from "../router";
import { EmptyState, PageHeader } from "../components/Page";
import { PageGuide } from "../components/PageGuide";
import { button, field, versionName } from "../ui";

// Two PDFs next to each other, each scrolling on its own. The chosen pair lives in the address
// (#/compare?a=...&b=...), so a finding can link straight here. On a phone two embedded PDFs are
// too small to read, so each side becomes a button that opens the PDF in the browser's viewer.

export function Compare() {
  const { query } = useRoute();
  const a = query.get("a");
  const b = query.get("b");
  const docs = useQuery({ queryKey: ["documents"], queryFn: api.documents });
  const options = docs.data ?? [];
  const name = (id: string | null) => {
    const v = options.find((o) => o.id === id);
    return v ? versionName(v) : "";
  };

  const picker = (label: string, value: string | null, set: (v: string) => void) => (
    <label className="block min-w-0">
      <span className="caption-4 text-muted">{label}</span>
      <select className={`${field} mt-1`} value={value ?? ""} onChange={(e) => set(e.target.value)}>
        <option value="">Choose a document</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {versionName(o)}
          </option>
        ))}
      </select>
    </label>
  );

  const pane = (label: string, id: string | null) =>
    id ? (
      <>
        <iframe
          title={name(id) || label}
          src={api.fileUrl(id)}
          className="hidden h-full min-h-[32rem] w-full rounded-card border border-border bg-surface md:block"
        />
        <a className={`${button} w-full md:hidden`} href={api.fileUrl(id)} target="_blank" rel="noreferrer">
          Open {name(id) || label}
        </a>
      </>
    ) : (
      <div className="hidden rounded-card border border-dashed border-border md:block">
        <EmptyState icon="documents" title={`Choose ${label}`} description="Pick it from the list above." />
      </div>
    );

  return (
    <div className="flex flex-col gap-6 px-4 py-6 sm:px-6 md:h-screen lg:px-8">
      <PageHeader title="Compare" description="Read two policies side by side." />
      <PageGuide
        id="compare"
        purpose="Useful when a finding points at two policies and you want the full context."
        steps={[
          "Choose document A and document B.",
          "Both PDFs open next to each other and scroll on their own.",
          "Press Swap to change sides.",
        ]}
      />
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        {picker("Document A", a, (v) => go(compareHref(v, b)))}
        <button className={button} onClick={() => go(compareHref(b, a))} disabled={!a && !b}>
          Swap
        </button>
        {picker("Document B", b, (v) => go(compareHref(a, v)))}
      </div>
      <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-2">
        {pane("document A", a)}
        {pane("document B", b)}
      </div>
    </div>
  );
}
