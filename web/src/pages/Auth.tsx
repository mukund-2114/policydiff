import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ApiError, api } from "../api";
import { AnimatedHeight } from "../components/AnimatedHeight";
import { BrandMark } from "../components/Nav";
import { field, primary } from "../ui";

// The screen before sign-in. Left: what the product does, shown with one sample finding rather
// than paragraphs. Right: the form. "Create account" appears only when the server allows signup
// (ALLOW_SIGNUP, see api/app/routers/auth.py).

type Mode = "signin" | "signup";
const MIN_PASSWORD = 10; // same rule as the api

export function Auth({ productName }: { productName: string }) {
  const options = useQuery({ queryKey: ["auth-options"], queryFn: api.authOptions });
  // A link to #/signup opens on Create account, so it can be sent to someone new.
  const [mode, setMode] = useState<Mode>(
    window.location.hash === "#/signup" ? "signup" : "signin",
  );
  const canSignUp = Boolean(options.data?.signup);

  return (
    <main className="grid min-h-screen bg-bg lg:grid-cols-[1fr_minmax(420px,520px)]">
      <Showcase productName={productName} />
      <section className="flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <BrandMark size={32} />
            <span className="text-lg font-semibold">{productName}</span>
          </div>
          {/* `key={mode}` makes React draw these fresh on each switch, so the fade-in replays. */}
          {/* AnimatedHeight lets each box grow or shrink smoothly when the other mode is taller. */}
          <AnimatedHeight>
            <div key={`title-${mode}`} className="fade-in">
              <h1 className="text-2xl font-semibold">
                {mode === "signin" ? "Sign in" : "Create your account"}
              </h1>
              <p className="mt-1 text-muted">
                {mode === "signin"
                  ? "Use the email and password for your workspace."
                  : "You get a private workspace. Only you can see its documents."}
              </p>
            </div>
          </AnimatedHeight>
          {canSignUp && <ModeSwitch mode={mode} onChange={setMode} />}
          <AnimatedHeight className="mt-6">
            <div key={`form-${mode}`} className="fade-in fade-in-late">
              {mode === "signin" || !canSignUp ? <SignInForm /> : <SignUpForm />}
            </div>
          </AnimatedHeight>
        </div>
      </section>
    </main>
  );
}

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => onChange(m)}
      className={`relative z-10 h-8 flex-1 rounded-sm font-medium transition-colors duration-200 ${
        mode === m ? "text-text" : "text-muted hover:text-text"
      }`}
    >
      {label}
    </button>
  );
  // One white pill behind the two buttons. It slides to the chosen side instead of jumping.
  return (
    <div role="tablist" className="relative mt-6 flex rounded-ctl border border-border bg-surface-2 p-1">
      <span
        aria-hidden="true"
        className="slide absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-sm bg-surface shadow-xs ring-1 ring-border"
        style={{ transform: mode === "signup" ? "translateX(100%)" : "translateX(0)" }}
      />
      {tab("signin", "Sign in")}
      {tab("signup", "Create account")}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="flex items-baseline justify-between">
        <span className="font-medium">{label}</span>
        {hint && <span className="text-xs text-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

function PasswordInput({
  value,
  onChange,
  autoComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        className={`${field} pr-16`}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-muted hover:text-text"
        aria-label={shown ? "Hide password" : "Show password"}
      >
        {shown ? "Hide" : "Show"}
      </button>
    </div>
  );
}

function ErrorLine({ error }: { error: unknown }) {
  return (
    <p role="alert" className="rounded-ctl border border-danger/30 bg-danger/5 px-3 py-2 text-danger">
      {error instanceof ApiError ? error.message : "Something went wrong. Try again."}
    </p>
  );
}

function SignInForm() {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => api.login(email, password),
    onSuccess: (user) => qc.setQueryData(["me"], user),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        login.mutate();
      }}
    >
      <Field label="Email">
        <input
          className={field}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label="Password">
        <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
      </Field>
      {login.isError && <ErrorLine error={login.error} />}
      <button className={`${primary} h-10 w-full justify-center`} disabled={login.isPending}>
        {login.isPending ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}

function SignUpForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [password, setPassword] = useState("");
  const short = password.length > 0 && password.length < MIN_PASSWORD;
  const signup = useMutation({
    mutationFn: () => api.signup(email, password, name, organization),
    onSuccess: (user) => qc.setQueryData(["me"], user),
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!short) signup.mutate();
      }}
    >
      <Field label="Your name">
        <input
          className={field}
          autoComplete="name"
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Work email">
        <input
          className={field}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <Field label="Organization" hint="Optional, names your workspace">
        <input
          className={field}
          autoComplete="organization"
          value={organization}
          onChange={(e) => setOrganization(e.target.value)}
        />
      </Field>
      <Field label="Password" hint={`${MIN_PASSWORD} characters or more`}>
        <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
      </Field>
      <PasswordMeter length={password.length} />
      {signup.isError && <ErrorLine error={signup.error} />}
      <button
        className={`${primary} h-10 w-full justify-center`}
        disabled={signup.isPending || short}
      >
        {signup.isPending ? "Creating account" : "Create account"}
      </button>
      <p className="text-xs text-muted">
        After you sign up, add your OpenAI key in Settings. The app uses it to read and compare
        your documents.
      </p>
    </form>
  );
}

// Four bars that fill as the password gets longer. Length is the rule the api checks.
function PasswordMeter({ length }: { length: number }) {
  const filled = length === 0 ? 0 : length < MIN_PASSWORD ? 1 : length < 14 ? 2 : length < 18 ? 3 : 4;
  const colour = filled <= 1 ? "bg-danger" : filled === 2 ? "bg-warn" : "bg-ok";
  return (
    <div className="flex gap-1" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`h-1 flex-1 rounded-full ${i <= filled ? colour : "bg-border"}`} />
      ))}
    </div>
  );
}

// The left panel on wide screens: one line on what the product does and a sample finding drawn
// the way the review queue draws one. Hidden on phones, where the form matters more.
function Showcase({ productName }: { productName: string }) {
  return (
    <aside className="hidden border-r border-border bg-surface lg:flex lg:flex-col lg:p-12">
      <div className="flex items-center gap-3">
        <BrandMark size={32} />
        <span className="text-lg font-semibold">{productName}</span>
      </div>

      <div className="mx-auto my-auto w-full max-w-lg">
        {/* Heading 3 with the one text gradient in the app (D74); line broken where the thought breaks. */}
        <h2 className="hero-heading max-w-[680px] text-4xl leading-10 font-semibold">
          Find where your
          <br />
          policies disagree.
        </h2>
        <p className="mt-3 max-w-[680px] text-base text-muted">
          Upload your policies. Every clause is compared with the rest, and each conflict comes
          with the exact words from both sides.
        </p>
        <SampleFinding />
      </div>

    </aside>
  );
}

function SampleFinding() {
  return (
    <figure className="mt-8 overflow-hidden rounded-ctl border border-border bg-bg" aria-label="Example finding">
      <div className="flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <span className="font-medium">Expense claim deadline</span>
        <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-medium text-danger">
          Conflict, 94%
        </span>
      </div>
      <div className="grid grid-cols-2 divide-x divide-border">
        <Quote doc="Expense Policy v3" clause="5.1" text="Claims must be submitted within 30 days of the expense." mark="30 days" />
        <Quote doc="Travel Policy v2" clause="5.1" text="Submit travel claims no later than 60 days after return." mark="60 days" />
      </div>
    </figure>
  );
}

function Quote({ doc, clause, text, mark }: { doc: string; clause: string; text: string; mark: string }) {
  const [before, after] = text.split(mark);
  return (
    <div className="space-y-2 p-4">
      <p className="text-xs text-muted">
        {doc} <span className="font-mono">{clause}</span>
      </p>
      <p className="font-mono text-sm leading-relaxed">
        {before}
        <mark className="rounded-sm bg-warn/20 px-0.5 text-text">{mark}</mark>
        {after}
      </p>
    </div>
  );
}
