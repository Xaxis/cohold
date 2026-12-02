import type { ReactNode } from "react";

/**
 * A wide table that scrolls sideways on narrow screens. It takes focus so a keyboard can scroll
 * it too (WCAG 2.1.1), and names itself so a screen reader says what the focused region is.
 */
export function ScrollX({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable region must be focusable to scroll by keyboard.
    <section className="scroll-x" tabIndex={0} aria-label={label}>
      {children}
    </section>
  );
}
