import { type App, json, type Services } from '../../platform/http.ts';

/** What one is told, where and when. */
export function noticeRoutes(app: App, { engine: { notices } }: Services) {
  app.get('/v1/me/notices', async (c) => c.json(await notices.settings(c.get('account').id)));
  app.post('/v1/me/notices', async (c) => {
    await notices.set(c.get('account').id, await json(c));
    return c.body(null, 204);
  });
  app.post('/v1/me/room', async (c) => {
    await notices.openRoom(c.get('account').id, await json(c));
    return c.body(null, 204);
  });
  app.delete('/v1/me/room', async (c) => {
    await notices.closeRoom(c.get('account').id);
    return c.body(null, 204);
  });
}
