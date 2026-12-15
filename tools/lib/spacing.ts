// What a shot checks of the page's vertical rhythm: no heading sits on the box it introduces (a
// table, a card, a panel) without a gap, and no section heading is crammed under the box before
// it. Both slipped through review once (the threat tables' group labels, the charter's contents,
// the research page's last card), and the first again where the box was a card inside a grid.
// Run in the page; returns each cramped pair, named.
export function crampedBlocks(): string[] {
  const out: string[] = [];
  const width = document.documentElement.clientWidth;
  const name = (el: Element) => {
    const cls =
      typeof el.className === "string" && el.className.trim() !== ""
        ? `.${el.className.trim().split(/\s+/)[0]}`
        : "";
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    return `${el.tagName.toLowerCase()}${cls} "${text}"`;
  };
  // Laid out and shown: not hidden, and not inside a closed <details> beyond its summary.
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const shut = el.closest("details:not([open])");
    if (shut && !el.closest("summary")) return false;
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  // A box: something drawn with a border or a fill of its own, narrower than a full-bleed band.
  const boxed = (el: Element) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width >= width * 0.95) return false;
    const border = (w: string, st: string) => Number.parseFloat(w) > 0 && st !== "none";
    const fill = s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent";
    return (
      fill ||
      (border(s.borderTopWidth, s.borderTopStyle) &&
        border(s.borderBottomWidth, s.borderBottomStyle))
    );
  };
  const headings = [...document.querySelectorAll("main h2, main h3, main .label")].filter(
    (h) =>
      visible(h) &&
      !getComputedStyle(h).display.startsWith("inline") &&
      !h.closest(".sr-only, svg, .card, .panel, table"),
  );
  for (const h of headings) {
    const hr = h.getBoundingClientRect();
    // The box it introduces: its next sibling when that is a box, or, when the sibling is a bare
    // grid or row of boxes (cards side by side), that grid's first child.
    const next = h.nextElementSibling;
    const first = next?.firstElementChild;
    const lays = next ? /grid|flex/.test(getComputedStyle(next).display) : false;
    const box =
      next && visible(next) && boxed(next)
        ? next
        : next && lays && visible(next) && first && visible(first) && boxed(first)
          ? first
          : null;
    // A label beside its box in a row (a caption and a stamp) introduces nothing below it.
    const br = box?.getBoundingClientRect();
    const beside = br ? br.left >= hr.right || br.right <= hr.left : false;
    if (box && br && !beside) {
      const gap = br.top - hr.bottom;
      if (gap < 6) out.push(`${name(h)} sits ${Math.round(gap)} px above ${name(box)}`);
    }
    // The box before a section heading, in the same column.
    if (h.tagName !== "H2" || h.classList.contains("label")) continue;
    let nearest: { el: Element; bottom: number } | null = null;
    for (const b of document.querySelectorAll("main *")) {
      if (b === h || b.contains(h) || h.contains(b) || !visible(b) || !boxed(b)) continue;
      const r = b.getBoundingClientRect();
      if (r.bottom > hr.top || r.right <= hr.left || r.left >= hr.right) continue;
      if (!nearest || r.bottom > nearest.bottom) nearest = { el: b, bottom: r.bottom };
    }
    if (nearest && hr.top - nearest.bottom < 40)
      out.push(`${name(h)} is ${Math.round(hr.top - nearest.bottom)} px under ${name(nearest.el)}`);
  }
  return out;
}
