import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, type User } from "./api";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PageTransition } from "./components/Motion";
import { Nav } from "./components/Nav";
import { Account } from "./pages/Account";
import { Ask } from "./pages/Ask";
import { Audit } from "./pages/Audit";
import { AnswerKey } from "./pages/AnswerKey";
import { Auth } from "./pages/Auth";
import { Compare } from "./pages/Compare";
import { DocumentDetail } from "./pages/DocumentDetail";
import { Documents } from "./pages/Documents";
import { Findings } from "./pages/Findings";
import { Home } from "./pages/Home";
import { Search } from "./pages/Search";
import { Settings } from "./pages/Settings";
import { SampleCompare } from "./pages/SampleCompare";
import { SampleViewer } from "./pages/SampleViewer";
import { Samples } from "./pages/Samples";
import { Status } from "./pages/Status";
import { useRoute } from "./router";

const PRODUCT_NAME = "Policy Diff";

function Shell({ user }: { user: User }) {
  const qc = useQueryClient();
  const { path } = useRoute();
  const page = path[0] ?? "home";
  const samples = useQuery({ queryKey: ["samples"], queryFn: api.samplesAvailable });
  const logout = useMutation({
    mutationFn: api.logout,
    onSuccess: () => qc.setQueryData(["me"], null),
  });

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Nav
        productName={PRODUCT_NAME}
        user={user}
        page={page}
        showSamples={Boolean(samples.data)}
        onSignOut={() => logout.mutate()}
      />
      <main className="min-w-0 flex-1">
      <ErrorBoundary resetKey={path.join("/")}>
      <PageTransition id={path.join("/") || "home"}>
      {page === "documents" && path[1] ? (
        <DocumentDetail id={path[1]} user={user} />
      ) : page === "samples" && path[1] ? (
        <SampleViewer id={path[1]} />
      ) : page === "samples" ? (
        <Samples />
      ) : page === "sample-compare" ? (
        <SampleCompare />
      ) : page === "findings" ? (
        <Findings />
      ) : page === "ask" ? (
        <Ask />
      ) : page === "audit" ? (
        <Audit />
      ) : page === "settings" ? (
        <Settings />
      ) : page === "search" ? (
        <Search />
      ) : page === "compare" ? (
        <Compare />
      ) : page === "answer-key" ? (
        <AnswerKey />
      ) : page === "status" ? (
        <Status />
      ) : page === "account" ? (
        <Account user={user} />
      ) : page === "documents" ? (
        <Documents user={user} />
      ) : (
        <Home user={user} />
      )}
      </PageTransition>
      </ErrorBoundary>
      </main>
    </div>
  );
}

export function App() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () =>
      api.me().catch((e) => {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }),
  });
  if (me.isPending) return null;
  return (
    <MotionConfig reducedMotion="user">
      {/* Signing in or out fades between the sign-in screen and the app. */}
      <PageTransition id={me.data ? "app" : "auth"}>
        {me.data ? <Shell user={me.data} /> : <Auth productName={PRODUCT_NAME} />}
      </PageTransition>
      {/* Small notices in the corner after an action, such as "Finding confirmed". */}
      <Toaster
        position="bottom-right"
        theme="system"
        closeButton
        toastOptions={{
          className: "!rounded-card !border-border !bg-surface !text-text !shadow-md !font-sans",
          descriptionClassName: "!text-muted",
        }}
      />
    </MotionConfig>
  );
}
