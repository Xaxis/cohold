/** Test domains no one receives mail at. */
const TEST_MAIL = /@(example\.(com|org|net)|resend\.dev)$/i;

/**
 * A sign-in the owner's console shouldn't count: a test address, or a browser carrying the
 * `cohold_quiet=1` cookie, which live checks set. It hides nothing but the count.
 */
export function quietSignIn(req: Request, email?: string | null): boolean {
  return (
    /(?:^|;\s*)cohold_quiet=1(?:;|$)/.test(req.headers.get("cookie") ?? "") ||
    (!!email && TEST_MAIL.test(email))
  );
}
