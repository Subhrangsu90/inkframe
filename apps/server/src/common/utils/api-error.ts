/**
 * An error the client is meant to see. Its message and details are sent as they
 * are, so never put document content or internal information in them. Any other
 * error becomes a plain 500.
 */
class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  static badRequest(message = 'The request is not valid.', details?: unknown) {
    return new ApiError(400, 'bad_request', message, details);
  }

  static unauthorized(message = 'Sign in first.') {
    return new ApiError(401, 'unauthorized', message);
  }

  /** `code` can say more, such as `no_access` (product plan, section 4.14). */
  static forbidden(message = 'You are not allowed to do this.', code = 'forbidden') {
    return new ApiError(403, code, message);
  }

  /** `code` can say more, such as `folder_not_found`. */
  static notFound(message = 'There is nothing at this address.', code = 'not_found') {
    return new ApiError(404, code, message);
  }

  /** `code` can say more, such as `client_outdated`. */
  static conflict(message = 'This conflicts with the current state.', code = 'conflict') {
    return new ApiError(409, code, message);
  }

  static tooManyRequests(message = 'That was a lot at once. Wait a moment, then try again.') {
    return new ApiError(429, 'too_many_requests', message);
  }

  static unavailable(message = 'This is not available right now. Try again later.') {
    return new ApiError(503, 'unavailable', message);
  }
}

export default ApiError;
