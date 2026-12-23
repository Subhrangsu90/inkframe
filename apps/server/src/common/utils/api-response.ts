import type { Response } from 'express';

/**
 * Successful responses. The body is the data itself, typed with a schema from
 * `@inkframe/contracts`: `ApiResponse.ok<HealthResponse>(res, { ... })`.
 */
class ApiResponse {
  static ok<T>(res: Response, data: T) {
    res.status(200).json(data);
  }

  static created<T>(res: Response, data: T) {
    res.status(201).json(data);
  }

  static noContent(res: Response) {
    res.status(204).end();
  }
}

export default ApiResponse;
