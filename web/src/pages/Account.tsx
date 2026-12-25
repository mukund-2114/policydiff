import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { api, type User } from "../api";
import { Icon } from "../components/Icon";
import { Card, PageHeader } from "../components/Page";
import { field, page, primary } from "../ui";

// The Account page: everything a person can change about themselves in one place, plus a plain
// list of what their role lets them do, so nobody has to guess why a button is missing.
// Left column: profile, password, workspace name (admins only). Right column: access.

const RANK: Record<string, number> = { viewer: 0, reviewer: 1, admin: 2 };

// What each role can do, with a link to where it is done. Mirrors the role checks in the api
// routers (require_role); if a check there changes, change it here too.
const ACCESS: { group: string; items: { label: string; href: string; role: string }[] }[] = [
  {
    group: "Read and ask",
    items: [
      { label: "Read documents and findings", href: "#/documents", role: "viewer" },
      { label: "Ask questions about your policies", href: "#/ask", role: "viewer" },
      { label: "Search and compare documents", href: "#/search", role: "viewer" },
    ],
  },
  {
    group: "Work on documents",
    items: [
      { label: "Upload and process documents", href: "#/documents", role: "reviewer" },
      { label: "Run a conflict scan from a document", href: "#/documents", role: "reviewer" },
      { label: "Confirm or dismiss findings", href: "#/findings", role: "reviewer" },
    ],
  },
  {
    group: "Run the workspace",
    items: [
      { label: "Delete documents", href: "#/documents", role: "admin" },
      { label: "Choose models and API keys", href: "#/settings", role: "admin" },
      { label: "Read the audit log", href: "#/audit", role: "admin" },
      { label: "Rename the workspace", href: "#/account", role: "admin" },
    ],
  },
];

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function ErrorLine({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="text-sm text-danger" role="alert">
      {error.message}
    </p>
  );
}

function ProfileCard({ user }: { user: User }) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.name);
  const save = useMutation({
    mutationFn: () => api.updateProfile(name.trim()),
    onSuccess: (me) => {
      qc.setQueryData(["me"], me);
      toast.success("Name saved");
    },
  });
  const changed = name.trim() !== user.name && name.trim() !== "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (changed) save.mutate();
  };

  return (
    <Card title="Profile" description="How you appear in the app" icon="user" tint="indigo">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Name">
          <input className={field} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email" hint="Used to sign in, cannot be changed">
          <input className={`${field} bg-surface-2 text-muted`} value={user.email} readOnly />
        </Field>
        <ErrorLine error={save.error} />
        <button className={primary} disabled={!changed || save.isPending}>
          {save.isPending ? "Saving" : "Save name"}
        </button>
      </form>
    </Card>
  );
}

function PasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const save = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      toast.success("Password changed");
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Card title="Password" description="At least 10 characters" icon="lock" tint="slate">
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Current password">
          <input
            className={field}
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="New password">
          <input
            className={field}
            type="password"
            autoComplete="new-password"
            required
            minLength={10}
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <ErrorLine error={save.error} />
        <button className={primary} disabled={!current || next.length < 10 || save.isPending}>
          {save.isPending ? "Changing" : "Change password"}
        </button>
      </form>
    </Card>
  );
}

function WorkspaceCard({ user }: { user: User }) {
  const qc = useQueryClient();
  const isAdmin = user.role === "admin";
  const [name, setName] = useState(user.workspace ?? "");
  const save = useMutation({
    mutationFn: () => api.renameWorkspace(name.trim()),
    onSuccess: (me) => {
      qc.setQueryData(["me"], me);
      toast.success("Workspace renamed");
    },
  });
  const changed = name.trim() !== (user.workspace ?? "") && name.trim() !== "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (changed) save.mutate();
  };

  return (
    <Card
      title="Workspace"
      description="Everyone in it shares the same documents and findings"
      icon="building"
      tint="teal"
    >
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Workspace name" hint={isAdmin ? undefined : "Only an admin can rename it"}>
          <input
            className={isAdmin ? field : `${field} bg-surface-2 text-muted`}
            maxLength={100}
            readOnly={!isAdmin}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <ErrorLine error={save.error} />
        {isAdmin && (
          <button className={primary} disabled={!changed || save.isPending}>
            {save.isPending ? "Saving" : "Rename workspace"}
          </button>
        )}
      </form>
    </Card>
  );
}

function AccessCard({ role }: { role: string }) {
  const mine = RANK[role] ?? 0;
  return (
    <Card
      title="Your access"
      description={`What the ${role} role can do here`}
      icon="shield"
      tint="violet"
      actions={
        <span className="rounded-full bg-tone-violet-soft px-3 py-0.5 text-xs font-medium capitalize text-tone-violet">
          {role}
        </span>
      }
      flush
    >
      {ACCESS.map((g) => (
        <div key={g.group} className="border-b border-border px-4 py-3 last:border-0">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-subtle">{g.group}</p>
          <ul className="space-y-1">
            {g.items.map((i) => {
              const allowed = mine >= RANK[i.role];
              return (
                <li key={i.label} className="flex items-center gap-2 py-1">
                  <span
                    className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full ${
                      allowed ? "bg-ok/15 text-ok" : "bg-surface-2 text-subtle"
                    }`}
                  >
                    <Icon name={allowed ? "check" : "minus"} size={12} />
                  </span>
                  {allowed ? (
                    <a href={i.href} className="flex-1 hover:text-accent hover:underline">
                      {i.label}
                    </a>
                  ) : (
                    <span className="flex-1 text-muted">{i.label}</span>
                  )}
                  {!allowed && <span className="text-xs text-subtle">Needs {i.role}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </Card>
  );
}

export function Account({ user }: { user: User }) {
  return (
    <div className={page}>
      <PageHeader title="Account" description="Your details, your password and what you can do here." />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <ProfileCard user={user} />
          <PasswordCard />
          <WorkspaceCard user={user} />
        </div>
        <AccessCard role={user.role} />
      </div>
    </div>
  );
}
