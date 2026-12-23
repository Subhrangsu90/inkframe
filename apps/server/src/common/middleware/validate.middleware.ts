import type { RequestHandler } from 'express';
import type BaseDto from '../dto/base.dto';

/** Replaces `req.body` with the data the DTO accepts, or answers 400. */
const validate = (Dto: typeof BaseDto): RequestHandler => {
  return (req, _res, next) => {
    req.body = Dto.validate(req.body ?? {});
    next();
  };
};

export default validate;
