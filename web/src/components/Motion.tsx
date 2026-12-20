import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

// Motion settings in one place, so every movement in the app has the same feel: short, gentle,
// easing out. The library is Motion (motion.dev). <MotionConfig reducedMotion="user"> in App.tsx
// turns movement off for people who ask their system for less motion; fades still happen.

export const EASE = [0.22, 1, 0.36, 1] as const;

// A page appears with a fade and an 8px rise over 500 ms; the old one fades out in 200 ms first.
export function PageTransition({ id, children }: { id: string; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } }}
        exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE } }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// A softer version for content that swaps in place, such as the open finding.
export function FadeSwap({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        className={className}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } }}
        exit={{ opacity: 0, transition: { duration: 0.2, ease: EASE } }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
