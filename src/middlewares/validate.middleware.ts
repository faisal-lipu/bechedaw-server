import { NextFunction, Request, Response } from 'express';
import { ZodType } from 'zod';
import { sendError } from '../utils/apiResponse.js';

/**
 * Validates req.body against a Zod schema and replaces req.body with parsed data.
 */
export function validateBody<T>(schema: ZodType<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const firstIssue = result.error.issues[0];
      return sendError(
        res,
        400,
        firstIssue?.message || 'Invalid request payload.',
        result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      );
    }

    req.body = result.data;
    return next();
  };
}
