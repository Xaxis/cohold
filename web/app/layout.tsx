import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Newsreader, Schibsted_Grotesk } from "next/font/google";
import { headers } from "next/headers";
import Link from "next/link";
import { Mark } from "@/components/Mark";
import { Nav } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getViewer } from "@/server/auth/viewer";
import { isOwner } from "@/server/owner";
import { getSettings } from "@/server/settings";
import "./globals.css";
import "./system.css";
import "./landing.css";
import "./venture.css";
import "./pages.css";

const serif = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
  style: ["normal", "italic"],
  axes: ["opsz"],
});
const sans = Schibsted_Grotesk({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});
const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_ORIGIN ?? "https://cohold.space"),
  title: { default: "Cohold: the cap table nobody can quietly edit", template: "%s · Cohold" },
  description:
    "A venture's shares, charter and votes, kept as records its owners sign with Bitcoin keys. One charter binds founders too, and anyone can check every line against Bitcoin.",
  openGraph: { siteName: "Cohold", type: "website" },
  twitter: { card: "summary_large_image" },
  other: {
    "cohold-build": process.env.COHOLD_BUILD ?? "dev",
    // Proves to ochk.app that Cohold's orangecheck project owns this domain (public by design).
    "oc-domain-verify": "fab51be34fde2c0ef9cfb0c2a7124d66a4b8222fbbc61322",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0e" },
  ],
};

// Sets the saved theme before the first paint, so a dark-mode reader never sees a light flash.
const THEME = `try{var t=localStorage.getItem("cohold.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const nonce = h.get("x-nonce") ?? undefined;
  // Passkeys belong to one host: one made on a preview address can't sign on cohold.space.
  const home = new URL(process.env.PUBLIC_ORIGIN ?? "https://cohold.space").host;
  const host = h.get("host") ?? home;
  const preview = host !== home && !host.startsWith("localhost");
  const viewer = await getViewer().catch(() => undefined);
  const notice = (await getSettings().catch(() => null))?.notice ?? null;
  // The owner's console tracker, served from this domain (next.config.ts); only on cohold.space.
  const site =
    !preview && process.env.OPS_ORIGIN && /^ws_[A-Za-z0-9_-]+$/.test(process.env.OPS_SITE ?? "")
      ? process.env.OPS_SITE
      : undefined;
  return (
    <html
      lang="en"
      className={`${serif.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string, no input */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME }} />
        {site ? (
          // Counts visits without cookies; invite links and drafts carry tokens and ids, so they
          // are never counted.
          <script
            defer
            nonce={nonce}
            src="/_o/s.js"
            data-site={site}
            data-exclude="/invite/**,/drafts/**"
          />
        ) : null}
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Cohold home">
              <Mark size={28} />
              Cohold
            </Link>
            <nav className="nav" aria-label="Main">
              <Nav signedIn={!!viewer} owner={isOwner(viewer)} />
              <ThemeToggle />
            </nav>
          </div>
        </header>
        {preview ? (
          <p
            className="note warn small"
            style={{ margin: 0, borderRadius: 0, textAlign: "center" }}
          >
            This is a preview address. Keys made here only work here: for real ventures, use{" "}
            <a href={`https://${home}`}>{home}</a>.
          </p>
        ) : null}
        {notice ? (
          <p className={`site-notice ${notice.tone}`} role="status">
            {notice.text}
          </p>
        ) : null}
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="wrap">
            <div className="cols">
              <div>
                <Link href="/" className="brand" aria-label="Cohold home">
                  <Mark size={26} />
                  Cohold
                </Link>
                <p style={{ marginTop: 14, maxWidth: "30em" }}>
                  Cohold never holds your keys or your money. Every record here is signed by its
                  owners and anchored to Bitcoin, so the register outlives the site that shows it.
                </p>
              </div>
              <nav aria-label="Ventures">
                <h2>Ventures</h2>
                <ul>
                  <li>
                    <Link href="/ventures">Browse ventures</Link>
                  </li>
                  <li>
                    <Link href={viewer ? "/home" : "/signin?next=/home"}>Start a venture</Link>
                  </li>
                  <li>
                    <Link href="/v/demo-co">The demo venture</Link>
                  </li>
                  <li>
                    <Link href="/connect">Connect an assistant</Link>
                  </li>
                  <li>
                    <Link href="/pricing">Pricing</Link>
                  </li>
                </ul>
              </nav>
              <nav aria-label="Check">
                <h2>Check</h2>
                <ul>
                  <li>
                    <Link href="/verify">Verify a venture</Link>
                  </li>
                  <li>
                    <Link href="/how">How it works</Link>
                  </li>
                  <li>
                    <Link href="/privacy">Privacy</Link>
                  </li>
                  <li>
                    <Link href="/terms">Terms</Link>
                  </li>
                  <li>
                    <a href="/api/witness">The witness key</a>
                  </li>
                </ul>
              </nav>
              <nav aria-label="Source">
                <h2>Source</h2>
                <ul>
                  <li>
                    <a href="https://github.com/Xaxis/cohold">Code (MIT)</a>
                  </li>
                  <li>
                    <a href="https://github.com/Xaxis/cohold/tree/main/docs/specs">Specs</a>
                  </li>
                  <li>
                    <a href="https://github.com/Xaxis/cohold/blob/main/docs/THREAT_MODEL.md">
                      Threat model
                    </a>
                  </li>
                </ul>
              </nav>
            </div>
            <div className="fine">
              <span>Records: canonical JSON · OC Stamps over BIP-322 · OpenTimestamps</span>
              <span>build {(process.env.COHOLD_BUILD ?? "dev").slice(0, 7)}</span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
