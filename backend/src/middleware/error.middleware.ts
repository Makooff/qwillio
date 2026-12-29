import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger';
import { storeError } from '../utils/error-store';

export function errorMiddleware(err: Error, req: Request, res: Response, _next: NextFunction): void {
  /* Un corps illisible ou trop gros est la faute de l'appelant (body-parser le
     dit par `type`): le rendre en 500 en faisait une fausse panne serveur, et
     remplissait le journal d'erreurs à la demande de n'importe qui. */
  const parse = err as Error & { type?: string; status?: number };
  if (typeof parse.type === 'string' && parse.status && parse.status >= 400 && parse.status < 500) {
    res.status(parse.status).json({ error: parse.status === 413 ? 'Request too large' : 'Invalid request body' });
    return;
  }

  logger.error('Unhandled error:', { message: err.message, stack: err.stack });
  storeError(err.message, err.stack || '', req.path);

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation error',
      details: err.errors,
    });
    return;
  }

  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
}
