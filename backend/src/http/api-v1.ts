import { Router } from 'express';

export const apiV1 = Router();

apiV1.get('/health', (_request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  response.json({ status: 'ok' });
});
