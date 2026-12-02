import type { BrowserContext } from "playwright-core";

// How every browser run here launches Chromium: on SwiftShader, never the box's GPU, which other
// projects' renders hold (the owner's rule: share the box).
export const CHROMIUM_ARGS = ["--use-angle=swiftshader", "--disable-gpu-watchdog"];

/**
 * Keeps a dev server's hot reload away from the pages a run drives. `next dev` watches the whole
 * repository, agents' worktrees under .claude/ included, and reloads or refreshes every open page
 * when anything there changes; a page reloaded mid-step loses what was typed and the step fails at
 * random. The page still needs its socket (/_next/hmr; /_next/webpack-hmr on older Next): without
 * one it never hydrates. So the socket is connected, and only the messages that reload, refresh or
 * patch the page are dropped (the types in next/dist/server/dev/hot-reloader-types.js). A
 * production server has no such socket.
 */
export const HOT_RELOAD = /\/_next\/(webpack-)?hmr/;
const RELOADS = new Set([
  "reloadPage",
  "serverComponentChanges",
  "staticParamsChanged",
  "addedPage",
  "removedPage",
  "middlewareChanges",
  "clientChanges",
  "serverOnlyChanges",
  "turbopack-message",
]);
/** Whether a message from the dev server would reload, refresh or patch the page. */
export function reloads(message: string | Buffer): boolean {
  if (typeof message !== "string") return false;
  try {
    const type = (JSON.parse(message) as { type?: unknown } | null)?.type;
    return typeof type === "string" && RELOADS.has(type);
  } catch {
    return false;
  }
}
export async function withoutHotReload<T extends BrowserContext>(ctx: T): Promise<T> {
  await ctx.routeWebSocket(HOT_RELOAD, (ws) => {
    const server = ws.connectToServer();
    server.onMessage((m) => {
      if (!reloads(m)) ws.send(m);
    });
  });
  return ctx;
}
