/** JSON calls from the browser to Cohold's own API. */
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
  const res = await fetch(path, {
    method,
    headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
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
