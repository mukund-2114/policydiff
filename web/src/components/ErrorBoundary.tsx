import { Component, type ReactNode } from "react";
import { button } from "../ui";

// Catches a crash inside one page so the rest of the app (the sidebar, other pages) keeps
// working. Without it, React removes the whole screen. `resetKey` is the current page: moving
// to another page clears the error.

type Props = { resetKey: string; children: ReactNode };
type State = { error: Error | null; key: string };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error) {
    console.error("page crashed", error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <p className="text-base font-semibold">This page could not be shown.</p>
        <p className="mt-1 text-muted">{this.state.error.message}</p>
        <button className={`${button} mt-4`} onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}
