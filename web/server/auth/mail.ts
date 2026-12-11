/**
 * Email through Resend: sign-in codes. There is no fallback sender: if cohold.space cannot send,
 * the request fails loudly rather than mail arriving from somewhere else.
 */
import { env } from "../env";
import { maskEmail } from "./people";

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

const SERIF = "Newsreader,Georgia,'Times New Roman',serif";
const SANS = "Inter,ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const MONO = "'IBM Plex Mono',ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace";

/** The frame every message shares: the mark, a body, and where it came from. */
export function frame(title: string, body: string, origin: string): string {
  const host = new URL(origin).host;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#efebe2;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efebe2;padding:40px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#f8f6f0;border:1px solid #d8d1c2;border-radius:6px;">
<tr><td style="padding:28px 32px 4px;font-family:${SERIF};color:#1b1f1d;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:16px;height:16px;border:2px solid #3f5b45;border-radius:50% 50% 0 0;border-bottom:2px solid #3f5b45;"></td>
<td style="padding-left:10px;font-family:${SERIF};font-size:19px;letter-spacing:0.02em;">Cohold</td>
</tr></table>
</td></tr>
<tr><td style="padding:18px 32px 8px;font-family:${SANS};color:#1b1f1d;">${body}</td></tr>
<tr><td style="padding:12px 32px 26px;font-family:${SANS};font-size:12px;color:#5b625c;">Sent by <a href="${esc(origin)}" style="color:#3f5b45;text-decoration:none;">${esc(host)}</a></td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

export function codeMail(to: string, code: string, origin: string, key: string): Mail {
  const lead = "Your Cohold sign-in code:";
  const after =
    "It works once, for 10 minutes. If you didn't ask for it, ignore this email: nobody gets in without the code.";
  const text = `${lead}\n\n    ${code}\n\n${after}\n\n${origin}\n`;
  const body = `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#3a403b;">${esc(lead)}</p>
<p style="margin:0 0 22px;"><span style="display:inline-block;padding:14px 22px;background:#efebe2;border:1px solid #d8d1c2;border-radius:6px;font-family:${MONO};font-size:30px;font-weight:600;letter-spacing:0.2em;color:#1b1f1d;">${esc(code)}</span></p>
<p style="margin:0 0 6px;font-size:13px;line-height:1.55;color:#5b625c;">${esc(after)}</p>`;
  return {
    to,
    subject: `${code} is your Cohold sign-in code`,
    text,
    html: frame(`${code} is your Cohold sign-in code`, body, origin),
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
  const lead = "A new signing key was added to your Cohold account:";
  const kind =
    k.kind === "passkey" ? "a passkey" : k.kind === "device" ? "this browser" : "a wallet";
  const after =
    "If that was you, there's nothing to do. If it wasn't, sign in, check your keys, and tell your co-founders before anyone signs with it.";
  const text = `${lead}\n\n    ${k.address} (${kind})\n\n${after}\n\n${origin}/key\n`;
  const body = `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#3a403b;">${esc(lead)}</p>
<p style="margin:0 0 22px;"><span style="display:inline-block;padding:12px 16px;background:#efebe2;border:1px solid #d8d1c2;border-radius:6px;font-family:${MONO};font-size:13px;color:#1b1f1d;word-break:break-all;">${esc(k.address)}</span> <span style="font-size:13px;color:#5b625c;">${esc(kind)}</span></p>
<p style="margin:0 0 6px;font-size:13px;line-height:1.55;color:#5b625c;">${esc(after)}</p>`;
  return {
    to,
    subject: "A new key was added to your Cohold account",
    text,
    html: frame("A new key was added to your Cohold account", body, origin),
    key,
  };
}

/** Tells the person orangecheck sign-in was linked to their account: a new way in, like a key. */
export function ocLinkedMail(to: string, did: string, origin: string, key: string): Mail {
  const lead = "orangecheck sign-in was linked to your Cohold account:";
  const after =
    "If that was you, there's nothing to do. If it wasn't, sign in, unlink it on your key page, and tell your co-founders.";
  const text = `${lead}\n\n    ${did}\n\n${after}\n\n${origin}/key\n`;
  const body = `<p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#3a403b;">${esc(lead)}</p>
<p style="margin:0 0 22px;"><span style="display:inline-block;padding:12px 16px;background:#efebe2;border:1px solid #d8d1c2;border-radius:6px;font-family:${MONO};font-size:13px;color:#1b1f1d;word-break:break-all;">${esc(did)}</span></p>
<p style="margin:0 0 6px;font-size:13px;line-height:1.55;color:#5b625c;">${esc(after)}</p>`;
  return {
    to,
    subject: "orangecheck was linked to your Cohold account",
    text,
    html: frame("orangecheck was linked to your Cohold account", body, origin),
    key,
  };
}
