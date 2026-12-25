import { ErrorBody } from '@inkframe/contracts';

/** An answer from the server that isn't a success. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    /** Such as `no_access` (product plan, section 4.14). */
    readonly code: string,
  ) {
    super(`The server answered ${status} ${code}`);
  }
}

/** Calls the server through the app's own address, so the session cookie is sent. */
export async function callApi(method: 'GET' | 'POST' | 'PATCH', path: string, body?: object) {
  const response = await fetch(path, {
    method,
    headers: body && { 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorBody.safeParse(answer);
    throw new ApiError(response.status, error.data?.code ?? 'unknown');
  }
  return answer;
}
