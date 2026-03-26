import { Hono } from 'hono';
import { createEntryRoute } from '@line-crm/db';
import type { Env } from '../index.js';

export const entryRoutes = new Hono<Env>();

// POST /api/entry-routes - create a new entry route (ref code)
entryRoutes.post('/api/entry-routes', async (c) => {
  try {
    const body = await c.req.json<{ name: string; code: string }>();

    if (!body.name || !body.code) {
      return c.json({ success: false, error: 'name and code are required' }, 400);
    }

    const item = await createEntryRoute(c.env.DB, {
      refCode: body.code,
      name: body.name,
    });

    return c.json({ success: true, data: item }, 201);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    if (message.includes('UNIQUE constraint')) {
      return c.json({ success: false, error: 'このrefコードは既に使われています' }, 409);
    }
    console.error('POST /api/entry-routes error:', err);
    return c.json({ success: false, error: 'Internal server error' }, 500);
  }
});
