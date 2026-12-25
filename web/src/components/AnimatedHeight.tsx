import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

// A box whose height glides to fit its content instead of snapping. It measures the content
// with a ResizeObserver and sets the box to that many pixels; CSS animates the change (the
// `grow` class in index.css, which is off for people who ask for less motion).
// `overflow: clip` with a small margin hides content while the box is still short, without
// cutting off the focus ring around a field.

export function AnimatedHeight({ children, className = "" }: { children: ReactNode; className?: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);

  // Measure after every render: a switch of mode re-renders this box, so the new height is set
  // straight away. setHeight with an unchanged number does nothing, so this cannot loop.
  useLayoutEffect(() => {
    if (inner.current) setHeight(inner.current.offsetHeight);
  });

  // Also watch for changes that happen without a render here, such as an error line appearing
  // inside a form or a font finishing loading.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={`grow-height ${className}`} style={{ height, overflow: "clip", overflowClipMargin: 6 }}>
      <div ref={inner}>{children}</div>
    </div>
  );
}
