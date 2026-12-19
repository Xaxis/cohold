/** JSON calls from the browser to Cohold's own API. They never throw: a failure is an answer. */

/** What a call says when Cohold couldn't be reached at all. */
export const OFFLINE = "Cohold couldn't be reached. Check your connection and try again.";
export interface Answer {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

export async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<Answer> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    // No answer at all (offline, a dropped connection, a phone waking up): an answer like any
    // other failure, so every caller's own "couldn't" path shows it and no button stays stuck.
    return { ok: false, status: 0, data: { message: OFFLINE } };
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    // An empty or non-JSON answer: the status says enough.
  }
  return { ok: res.ok, status: res.status, data };
}

export const post = (path: string, body: unknown = {}, headers?: Record<string, string>) =>
  call("POST", path, body, headers);

/** An orangecheck sign-in token travels to Cohold's server in this header and nowhere else. */
export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** The server's own sentence when it sent one, the fallback otherwise. */
export function messageOf(a: Answer, fallback: string): string {
  return typeof a.data.message === "string" && a.data.message !== "" ? a.data.message : fallback;
}
