import { z } from 'zod';
import { read } from '@kete/work';
import { type App, id, json, type Services } from '../../platform/http.ts';

const FIRST = {
  fr: ['C’est prêt', 'Suscito vous préviendra ici.'],
  en: ['All set', 'Suscito will tell you here.'],
} as const;

/** Where one is told of what awaits them, when Suscito is not open. */
export function deviceRoutes(app: App, { push }: Services) {
  app.get('/v1/me/devices', async (c) =>
    c.json({ key: push.key, devices: await push.devices(c.get('account').id) }),
  );
  app.post('/v1/me/devices', async (c) => {
    const { subscription, name } = read(
      z.object({ subscription: z.unknown(), name: z.string().max(80).default('') }),
      await json(c),
    );
    const { id: person, locale } = c.get('account');
    const before = (await push.devices(person)).map((d) => d.id);
    const device = await push.add(person, subscription, name);
    // One sees at once that it works, or that the device keeps it silent.
    if (!before.includes(device.id)) {
      const [title, text] = FIRST[locale === 'fr' ? 'fr' : 'en'];
      await push.send(person, { title, text, path: '/', subject: 'first' }, device.id);
    }
    return c.json(device, 201);
  });
  app.delete('/v1/me/devices/:id', async (c) => {
    await push.remove(c.get('account').id, id(c));
    return c.body(null, 204);
  });
}
