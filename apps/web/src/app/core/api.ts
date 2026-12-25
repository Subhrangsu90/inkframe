import { ErrorBody } from '@nib0/contracts';
import { send, type Answer } from './send';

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

/** The data in an answer. Throws an `ApiError` when the server refused. */
export const readAnswer = ({ ok, status, body }: Answer): unknown => {
  if (!ok) throw new ApiError(status, ErrorBody.safeParse(body).data?.code ?? 'unknown');
  return body;
};

export const callApi = async (...request: Parameters<typeof send>) =>
  readAnswer(await send(...request));
