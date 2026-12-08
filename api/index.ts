import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../src/app.ts';

type ExpressLikeHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  next: (err?: unknown) => void
) => void;

export default function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    res.once('finish', finish);
    res.once('close', finish);

    const sendError = (err: unknown) => {
      console.error('Serverless API handler error:', err);
      if (!res.headersSent && !res.writableEnded) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(
          JSON.stringify({
            error:
              err instanceof Error && err.message
                ? err.message
                : 'Unable to process API request right now.',
          })
        );
      }
      finish();
    };

    try {
      (app as unknown as ExpressLikeHandler)(req, res, (err?: unknown) => {
        if (err) {
          sendError(err);
          return;
        }
        if (!res.headersSent && !res.writableEnded) {
          res.statusCode = 404;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'API endpoint not found.' }));
        }
        finish();
      });
    } catch (err) {
      sendError(err);
    }
  });
}
