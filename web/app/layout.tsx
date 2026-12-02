import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { headers } from "next/headers";
import Link from "next/link";
import { Mark } from "@/components/Mark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getViewer } from "@/server/auth/viewer";
import "./globals.css";

const serif = Source_Serif_4({ subsets: ["latin"], variable: "--font-serif", display: "swap" });
const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_ORIGIN ?? "https://cohold.space"),
  title: { default: "Cohold: own what you back", template: "%s · Cohold" },
  description:
    "Raise money by selling real ownership, under one signed charter that binds founders too. Every share, vote and rule is checkable against Bitcoin by anyone.",
  other: { "cohold-build": process.env.COHOLD_BUILD ?? "dev" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5f0" },
    { media: "(prefers-color-scheme: dark)", color: "#121316" },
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
  return (
    <html
      lang="en"
      className={`${serif.variable} ${sans.variable} ${mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string, no input */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="brand" aria-label="Cohold home">
              <Mark size={26} />
              Cohold
            </Link>
            <nav className="nav" aria-label="Main">
              <Link href="/ventures" className="wide">
                Ventures
              </Link>
              <Link href="/verify">Verify</Link>
              <Link href="/how" className="wide">
                How it works
              </Link>
              {viewer ? (
                <Link href="/home">Your ventures</Link>
              ) : (
                <Link href="/signin">Sign in</Link>
              )}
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
        <main id="main">{children}</main>
        <footer className="foot">
          <div className="wrap">
            <span>
              Cohold never holds your keys or your money. Every record here is signed by its owners
              and anchored to Bitcoin.
            </span>
            <span className="row">
              <Link href="/verify">Verify a venture</Link>
              <Link href="/how">How it works</Link>
              <a href="https://github.com/Xaxis/cohold">Source (MIT)</a>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
