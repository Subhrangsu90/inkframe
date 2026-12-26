/** What the server said, also when it refused. */
export interface Answer {
  ok: boolean;
  status: number;
  /** Null when it wasn't JSON. */
  body: unknown;
}

/**
 * Asks the server through the app's own address, so the session cookie is sent.
 * Apart from `callApi`, because main.ts uses it before the rest has loaded.
 */
export const send = async (
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body?: object,
): Promise<Answer> => {
  const response = await fetch(path, {
    method,
    headers: body && { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const { ok, status } = response;
  return { ok, status, body: await response.json().catch(() => null) };
};
