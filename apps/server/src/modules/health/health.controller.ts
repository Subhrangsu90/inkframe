import type { HealthResponse } from '@inkframe/contracts';
import { SCHEMA_VERSION } from '@inkframe-ui/model';
import type { Request, Response } from 'express';
import ApiResponse from '../../common/utils/api-response';

const check = (_req: Request, res: Response) => {
  ApiResponse.ok<HealthResponse>(res, { status: 'ok', schemaVersion: SCHEMA_VERSION });
};

export { check };
