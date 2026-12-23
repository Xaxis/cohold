/**
 * Email through Resend: sign-in codes. There is no fallback sender: if cohold.space cannot send,
 * the request fails loudly rather than mail arriving from somewhere else.
 */
import { CONTACT_EMAIL } from "../../lib/contact.ts";
import { env } from "../env.ts";
import { maskEmail } from "./people.ts";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Idempotency key: a retried send never delivers twice. */
  key: string;
}

export class MailError extends Error {}
export class MailNotConfigured extends MailError {}

/** Sends one message, or writes it to MAIL_DIR on a local run. */
export async function sendMail(mail: Mail): Promise<void> {
  const dir = process.env.MAIL_DIR;
  if (dir && process.env.NODE_ENV !== "production") {
    const { mkdir, writeFile } = await import("node:fs/promises");
    await mkdir(dir, { recursive: true });
    await writeFile(
      `${dir}/${String(Date.now())}-${mail.to}.txt`,
      `From: ${env().MAIL_FROM}\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}`,
    );
    return;
  }
  const key = env().RESEND_API_KEY;
  if (!key) throw new MailNotConfigured("RESEND_API_KEY is not set");
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        "idempotency-key": mail.key,
      },
      body: JSON.stringify({
        from: env().MAIL_FROM,
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        // A different reference on every email keeps Gmail from threading them together.
        headers: { "X-Entity-Ref-ID": mail.key },
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    throw new MailError(`Resend could not be reached (${e instanceof Error ? e.name : "error"})`);
  }
  if (res.ok) return;
  let name = "";
  try {
    const body = (await res.json()) as { name?: unknown };
    if (typeof body.name === "string") name = body.name;
  } catch {
    // The status alone says enough.
  }
  throw new MailError(`Resend answered ${String(res.status)} ${name} (to ${maskEmail(mail.to)})`);
}

const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes text for HTML mail. Every character the pattern matches has an entity. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

// Mail keeps the site's look in what email clients render: white paper, ink, square boxes, system
// sans (web fonts rarely load in mail) and a monospace for codes and keys. No images: many clients
// block them, and the message must read the same without.
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,'SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace";
const INK = "#0c0c10";
const INK_2 = "#3d3d46";
const INK_3 = "#676772";
const PAPER_2 = "#f4f4f1";
const RULE = "#e6e6e2";
const RULE_2 = "#cfcfc9";

const lead = (t: string) =>
  `<p style="margin:0 0 18px;font-size:16px;line-height:1.5;color:${INK};">${esc(t)}</p>`;
const after = (t: string) =>
  `<p style="margin:0 0 6px;font-size:14px;line-height:1.55;color:${INK_3};">${esc(t)}</p>`;
/** A key, a did or a link, set apart so it reads as exactly what it is. */
const exact = (t: string, note = "") =>
  `<p style="margin:0 0 22px;"><span style="display:inline-block;padding:12px 14px;background:${PAPER_2};border:1px solid ${RULE_2};font-family:${MONO};font-size:13px;line-height:1.5;color:${INK};word-break:break-all;">${esc(t)}</span>${note ? ` <span style="font-size:13px;color:${INK_3};">${esc(note)}</span>` : ""}</p>`;
/** A button that survives clients without CSS support: an ink cell around a plain link. */
const button = (href: string, label: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;"><tr><td style="background:${INK};"><a href="${esc(href)}" style="display:inline-block;padding:14px 22px;font-family:${SANS};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;

/** The frame every message shares: the name, a body, and where it came from. */
export function frame(title: string, body: string, origin: string): string {
  const host = new URL(origin).host;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:${PAPER_2};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER_2};padding:40px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid ${RULE_2};border-top:4px solid ${INK};text-align:left;">
<tr><td style="padding:24px 32px 0;font-family:${SANS};font-size:18px;font-weight:700;letter-spacing:-0.01em;color:${INK};">Cohold</td></tr>
<tr><td style="padding:20px 32px 10px;font-family:${SANS};color:${INK};">${body}</td></tr>
<tr><td style="padding:16px 32px 24px;border-top:1px solid ${RULE};font-family:${SANS};font-size:12px;line-height:1.5;color:${INK_3};">Sent by <a href="${esc(origin)}" style="color:${INK_2};">${esc(host)}</a>. Cohold never asks for a key by email.</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

export function codeMail(to: string, code: string, origin: string, key: string): Mail {
  const say = "Your Cohold sign-in code:";
  const then =
    "It works once, for 10 minutes. If you didn't ask for it, ignore this email: nobody gets in without the code.";
  const text = `${say}\n\n    ${code}\n\n${then}\n\n${origin}\n`;
  const body = `${lead(say)}
<p style="margin:0 0 22px;"><span style="display:inline-block;padding:14px 22px;background:${PAPER_2};border:1px solid ${INK};font-family:${MONO};font-size:30px;font-weight:600;letter-spacing:0.2em;color:${INK};">${esc(code)}</span></p>
${after(then)}`;
  return {
    to,
    subject: `${code} is your Cohold sign-in code`,
    text,
    html: frame(`${code} is your Cohold sign-in code`, body, origin),
    key,
  };
}

/** Invites a co-founder to a draft: who asked, which venture, and the one link that opens it. */
export function inviteMail(
  to: string,
  m: { from: string; venture: string; link: string },
  origin: string,
  key: string,
): Mail {
  const say = `${m.from} invited you to co-found ${m.venture} on Cohold.`;
  const then = "Nothing is signed until you sign it yourself, with your own key.";
  const text = `${say}\n\nReview the charter and accept here:\n${m.link}\n\n${then}\n`;
  const body = `${lead(say)}
${button(m.link, "Review the charter")}
<p style="margin:0 0 18px;font-size:13px;line-height:1.5;color:${INK_3};">Or open this link: <a href="${esc(m.link)}" style="color:${INK_2};word-break:break-all;">${esc(m.link)}</a></p>
${after(then)}`;
  return {
    to,
    subject: `Co-found ${m.venture} on Cohold`,
    text,
    html: frame(`Co-found ${m.venture} on Cohold`, body, origin),
    key,
  };
}

/** Tells the person a signing key was added, so a key someone else attached doesn't go unseen. */
export function keyAddedMail(
  to: string,
  k: { address: string; kind: string },
  origin: string,
  key: string,
): Mail {
  const say = "A new signing key was added to your Cohold account:";
  const kind =
    k.kind === "passkey" ? "a passkey" : k.kind === "device" ? "this browser" : "a wallet";
  const then =
    "If that was you, there's nothing to do. If it wasn't, sign in, check your keys, and tell your co-founders before anyone signs with it.";
  const text = `${say}\n\n    ${k.address} (${kind})\n\n${then}\n\n${origin}/key\n`;
  const body = `${lead(say)}
${exact(k.address, kind)}
${button(`${origin}/key`, "Check your keys")}
${after(then)}`;
  return {
    to,
    subject: "A new key was added to your Cohold account",
    text,
    html: frame("A new key was added to your Cohold account", body, origin),
    key,
  };
}

/**
 * The receipt for a deleted account, to the address Cohold just forgot: the last thing it sends. If
 * someone else deleted it, the person learns at once, and that their keys are still theirs.
 */
export function deletedMail(to: string, origin: string, key: string): Mail {
  const say = "Your Cohold account is deleted.";
  const what =
    "Cohold has deleted your email, name, drafts, sessions, connected apps and sign-in history, and no longer knows which keys are yours. Records you signed stay on their ventures' registers: they are public and permanent.";
  const then = `If this wasn't you, your keys are still yours: join again with the same passkey or wallet and you can sign for your ventures again, and write to ${CONTACT_EMAIL}.`;
  const text = `${say}\n\n${what}\n\n${then}\n\n${origin}\n`;
  const body = `${lead(say)}
${lead(what)}
${after(then)}`;
  return { to, subject: say, text, html: frame(say, body, origin), key };
}

/** Tells the person orangecheck sign-in was linked to their account: a new way in, like a key. */
export function ocLinkedMail(to: string, did: string, origin: string, key: string): Mail {
  const say = "orangecheck sign-in was linked to your Cohold account:";
  const then =
    "If that was you, there's nothing to do. If it wasn't, sign in, unlink it on your key page, and tell your co-founders.";
  const text = `${say}\n\n    ${did}\n\n${then}\n\n${origin}/key\n`;
  const body = `${lead(say)}
${exact(did)}
${button(`${origin}/key`, "Open your key page")}
${after(then)}`;
  return {
    to,
    subject: "orangecheck was linked to your Cohold account",
    text,
    html: frame("orangecheck was linked to your Cohold account", body, origin),
    key,
  };
}
