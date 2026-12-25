import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { toast } from "sonner";
import { api, type User } from "../api";
import { Icon, type IconName } from "../components/Icon";
import { Card, PageHeader } from "../components/Page";
import { button, page, primary, tone, type Tone } from "../ui";

// Start here: the first page a person sees. It says in one line what the app is for, shows one
// real-looking finding so the idea is concrete, walks through the three steps (add policies, scan,
// review) with a button for each, and ends with a map of the other pages. Each step ticks itself
// off from live data, so it doubles as a progress check for a new workspace.

const ACTIVE = ["queued", "parsing", "parsed", "chunking", "chunked", "embedding"];

// One line per page, in the words a manager would use.
const PAGES: { href: string; label: string; icon: IconName; tint: Tone; text: string }[] = [
  { href: "#/documents", label: "Documents", icon: "documents", tint: "sky", text: "Your policy PDFs. Upload, open and scan them." },
  { href: "#/findings", label: "Findings", icon: "findings", tint: "fuchsia", text: "Places where two policies disagree. Confirm or dismiss each." },
  { href: "#/ask", label: "Ask", icon: "ask", tint: "teal", text: "Ask a question in plain words; the answer quotes the policy." },
  { href: "#/search", label: "Search", icon: "search", tint: "indigo", text: "Find every clause about a topic across all policies." },
  { href: "#/compare", label: "Compare", icon: "compare", tint: "violet", text: "Read two policies side by side." },
];

function Step({
  n,
  done,
  title,
  text,
  children,
}: {
  n: number;
  done: boolean;
  title: string;
  text: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex gap-4 border-b border-border px-4 py-4 last:border-0">
      <span
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
          done ? "bg-ok text-white" : "bg-surface-2 text-muted ring-1 ring-border"
        }`}
        aria-label={done ? "Done" : `Step ${n}`}
      >
        {done ? <Icon name="check" size={14} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-muted">{text}</p>
        {children && <div className="mt-3 flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </li>
  );
}

// A sample finding, drawn like the real thing, so "a finding" means something before there is one.
function ExampleFinding() {
  const side = (doc: string, ref: string, quote: string) => (
    <div className="min-w-0 flex-1 rounded-ctl border border-border bg-surface p-3">
      <p className="text-xs font-medium text-muted">
        {doc} <span className="font-mono">{ref}</span>
      </p>
      <p className="mt-1 text-sm">"{quote}"</p>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">Numbers differ</span>
        <span className="text-xs text-muted">Example</span>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        {side("Travel policy", "5.1", "Travel expense claims must be submitted within 60 days of the end of the trip.")}
        {side("Expenses policy", "5.1", "Expense claims must be submitted within 30 days of the expense date.")}
      </div>
      <p className="text-sm text-muted">A traveller following one policy breaks the other. You decide which one to fix.</p>
    </div>
  );
}

export function Home({ user }: { user: User }) {
  const qc = useQueryClient();
  const canEdit = user.role === "admin" || user.role === "reviewer";
  const docs = useQuery({
    queryKey: ["documents"],
    queryFn: api.documents,
    refetchInterval: (q) => (q.state.data?.some((d) => ACTIVE.includes(d.status)) ? 2000 : false),
  });
  const findings = useQuery({ queryKey: ["findings"], queryFn: api.findings });
  const samples = useQuery({ queryKey: ["samples"], queryFn: api.samplesAvailable });
  // Only admins can read Settings; for them, check that the chosen chat model has a key.
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings, enabled: user.role === "admin" });
  const chatProvider = settings.data?.chat.provider;
  const needsKey = Boolean(
    chatProvider && chatProvider !== "ollama" && settings.data?.keys[chatProvider] && !settings.data.keys[chatProvider].set,
  );

  const loadDemo = useMutation({
    mutationFn: () => api.loadSamples("demo"),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(r.added ? `Added ${r.added} sample policies` : "The sample policies are already here", {
        description: r.added ? "They are being read now. Scan them once they show as ready." : undefined,
      });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const rows = docs.data ?? [];
  const ready = rows.filter((d) => d.status === "ready");
  const working = rows.filter((d) => ACTIVE.includes(d.status)).length;
  const all = findings.data ?? [];
  const open = all.filter((f) => f.status === "open").length;

  // Scan every ready document. The server skips pairs it has already judged, so this never pays
  // twice for the same pair; a document whose scan is already running answers 409 and is skipped.
  const scanAll = useMutation({
    mutationFn: async () => {
      const results = await Promise.allSettled(ready.map((v) => api.startScan(v.id)));
      return results.filter((r) => r.status === "fulfilled").length;
    },
    onSuccess: (n) =>
      n
        ? toast.success(`Scanning ${n} ${n === 1 ? "document" : "documents"}`, {
            description: "Findings appear as each scan finishes. Progress shows on each document.",
          })
        : toast.info("Scans are already running"),
  });

  const first = (user.name || "").split(" ")[0];

  return (
    <div className={page}>
      <PageHeader
        title={first ? `Welcome, ${first}` : "Welcome"}
        description="Policy Diff reads your policies and shows where two of them disagree, quoting both."
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <Card title="Get started" description="Three steps. The demo needs no files of your own." icon="checklist" tint="indigo" flush>
          <ol>
            <Step
              n={1}
              done={rows.length > 0}
              title="Add your policies"
              text={
                rows.length > 0
                  ? `${rows.length} in the library, ${ready.length} ready${working ? `, ${working} being read` : ""}.`
                  : "Upload policy PDFs, or try three sample policies from an invented airline."
              }
            >
              {canEdit && samples.data && rows.length === 0 && (
                <button className={primary} disabled={loadDemo.isPending} onClick={() => loadDemo.mutate()}>
                  <Icon name="play" />
                  {loadDemo.isPending ? "Adding" : "Try the 3-policy demo"}
                </button>
              )}
              {canEdit && (
                <a className={button} href="#/documents">
                  <Icon name="upload" />
                  Upload a PDF
                </a>
              )}
              {!canEdit && rows.length === 0 && (
                <span className="text-sm text-muted">Ask a reviewer or an admin to add policies.</span>
              )}
            </Step>
            <Step
              n={2}
              done={all.length > 0}
              title="Scan for conflicts"
              text={
                needsKey
                  ? "Scans use an AI model, so add an API key first."
                  : "Every clause is checked against the other policies. It runs in the background."
              }
            >
              {needsKey && (
                <a className={primary} href="#/settings">
                  <Icon name="key" />
                  Add an API key
                </a>
              )}
              {canEdit && !needsKey && (
                <button
                  className={all.length > 0 ? button : primary}
                  disabled={ready.length === 0 || scanAll.isPending}
                  onClick={() => scanAll.mutate()}
                  title={ready.length === 0 ? "Wait until at least one document is ready" : undefined}
                >
                  <Icon name="scan" />
                  {scanAll.isPending ? "Starting" : ready.length > 1 ? `Scan all ${ready.length} documents` : "Scan documents"}
                </button>
              )}
            </Step>
            <Step
              n={3}
              done={all.length > 0 && open === 0}
              title="Review what was found"
              text={
                all.length > 0
                  ? `${open} open of ${all.length}. Confirm the real ones, dismiss the rest.`
                  : "Each finding shows the two quotes. You confirm or dismiss it."
              }
            >
              <a className={all.length > 0 ? primary : button} href="#/findings">
                Open findings
                <Icon name="arrow" size={14} />
              </a>
              <a className={button} href="#/ask">
                Ask a question
              </a>
            </Step>
          </ol>
        </Card>

        <Card title="What a finding looks like" icon="findings" tint="fuchsia">
          <ExampleFinding />
        </Card>
      </div>

      <section aria-label="Pages">
        <h2 className="mb-3 font-semibold">Where things are</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PAGES.map((p) => (
            <a
              key={p.href}
              href={p.href}
              className="group flex items-start gap-3 rounded-card border border-border bg-surface p-4 shadow-xs transition-colors duration-200 hover:border-border-strong"
            >
              <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-ctl ${tone[p.tint].tile}`}>
                <Icon name={p.icon} size={17} />
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1 font-semibold group-hover:text-accent">
                  {p.label}
                  <span className="opacity-0 transition-opacity group-hover:opacity-100">
                    <Icon name="arrow" size={14} />
                  </span>
                </span>
                <span className="mt-0.5 block text-sm text-muted">{p.text}</span>
              </span>
            </a>
          ))}
          <a
            href="#/account"
            className="group flex items-start gap-3 rounded-card border border-dashed border-border-strong p-4 transition-colors duration-200 hover:bg-surface"
          >
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-ctl bg-surface-2 text-muted">
              <Icon name="shield" size={17} />
            </span>
            <span className="min-w-0">
              <span className="font-semibold group-hover:text-accent">What can I change?</span>
              <span className="mt-0.5 block text-sm text-muted">See what your role allows, and change your name or password.</span>
            </span>
          </a>
        </div>
      </section>
    </div>
  );
}
