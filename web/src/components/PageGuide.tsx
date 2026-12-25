import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Icon } from "./Icon";
import { EASE } from "./Motion";

// A short "how this page works" strip under a page title: one sentence on what the page is for and
// up to three numbered steps. People who know the page can hide it; the choice is remembered in
// this browser, and a small "How this page works" button brings it back.

export function PageGuide({ id, purpose, steps }: { id: string; purpose: string; steps: string[] }) {
  const key = `guide-hidden-${id}`;
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === "1");
  const toggle = (h: boolean) => {
    setHidden(h);
    if (h) localStorage.setItem(key, "1");
    else localStorage.removeItem(key);
  };

  return (
    <AnimatePresence initial={false} mode="wait">
      {hidden ? (
        <motion.button
          key="show"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-accent"
          onClick={() => toggle(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          <Icon name="help" size={14} />
          How this page works
        </motion.button>
      ) : (
        <motion.section
          key="guide"
          aria-label="How this page works"
          className="rounded-card border border-accent/25 bg-accent-soft px-4 py-3"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 text-accent">
              <Icon name="help" size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-text">{purpose}</p>
              <ol className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-3">
                {steps.map((s, i) => (
                  <li key={s} className="flex gap-2 text-sm text-text/80">
                    <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-surface font-mono text-xs font-semibold text-accent ring-1 ring-accent/25">
                      {i + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
            <button
              className="shrink-0 text-sm font-medium text-muted hover:text-text"
              onClick={() => toggle(true)}
            >
              Hide
            </button>
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
