/**
 * Server settings, parsed once. Anything missing fails loudly on first use with the variable's
 * name, never later as an undefined deep inside a request.
 */
import { z } from "zod";

const optional = (prefix?: string) =>
  z
    .string()
    .optional()
    .transform((s) => (s?.trim() ? s.trim() : undefined))
    .pipe(prefix ? z.string().startsWith(prefix).optional() : z.string().optional());

const schema = z.object({
  /** The origin the site is served on. Sign-in posts must come from it; passkeys are bound to its host. */
  PUBLIC_ORIGIN: z.url(),
  CODE_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(16),
  DATABASE_URL: z.string().startsWith("postgres"),
  /** A Resend key that can only send, and only from the site's domain. Until set, email sign-in says so. */
  RESEND_API_KEY: optional("re_"),
  MAIL_FROM: z.string().min(3).default("Cohold <signin@cohold.space>"),
  /** The ochk.app project for "Sign in with orangecheck". Until both are set, the button is hidden. */
  OC_PROJECT_KEY: optional(),
  OC_SIGNING_SECRET: optional(),
  /**
   * Who runs this site: comma-separated emails and orangecheck dids whose accounts open /admin.
   * Kept in settings, never in the repository. Until set, nobody does.
   */
  OWNER_EMAILS: optional(),
  OWNER_DIDS: optional(),
  /** The project's OC Connect key: every account gets an orangecheck identity. Until set, none do. */
  OCHK_CONNECT_KEY: optional("occ_sk_"),
  /**
   * The private key (64 hex) of this host's publication witness (DECISIONS D16). New charters name
   * its address, and the cron signs their checkpoints. Never change it: ventures that name the old
   * key would see their witness fall silent. Until set, new charters name no witness.
   */
  WITNESS_KEY: optional().pipe(
    z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  ),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`cohold is missing or has invalid settings: ${names}`);
  }
  cached = parsed.data;
  return cached;
}

export const ocEnabled = () => Boolean(env().OC_PROJECT_KEY && env().OC_SIGNING_SECRET);
export const connectEnabled = () => Boolean(env().OCHK_CONNECT_KEY);
