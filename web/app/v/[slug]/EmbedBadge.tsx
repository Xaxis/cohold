"use client";

import { useState } from "react";

/** The venture's badge and the one line that puts it on any site, linked back to this page. */
export function EmbedBadge({ slug, name, origin }: { slug: string; name: string; origin: string }) {
  const [copied, setCopied] = useState(false);
  const snippet = `<a href="${origin}/v/${slug}"><img src="${origin}/v/${slug}/badge.svg" alt="${name.replace(/"/g, "&quot;")}: a register anyone can check, on Cohold" width="320" height="84"></a>`;
  return (
    <details className="embed">
      <summary>Show this register on your own site</summary>
      <div className="embed-body">
        {/* biome-ignore lint/performance/noImgElement: the badge is the very SVG others embed; showing it as they will is the point */}
        <img src={`/v/${slug}/badge.svg`} alt="" width={320} height={84} />
        <p className="small muted" style={{ margin: 0 }}>
          The badge shows the venture's seal and what its register says now. It links here, where
          anyone can check it. Add <code>?theme=dark</code> to the image for a dark page.
        </p>
        <pre className="embed-code">{snippet}</pre>
        <button
          type="button"
          className="btn small"
          onClick={() =>
            void navigator.clipboard?.writeText(snippet).then(
              () => {
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              },
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy the code"}
        </button>
      </div>
    </details>
  );
}
