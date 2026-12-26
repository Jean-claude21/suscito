import { useMutation, useQuery } from '@tanstack/react-query';
import { call, client } from '../../shared/api.ts';

export interface DeviceJ {
  id: string;
  name: string;
  endpoint: string;
  at: string;
}
const able = () => 'serviceWorker' in navigator && 'PushManager' in window;
const installed = () => matchMedia('(display-mode: standalone)').matches;
/** There, only what is installed may tell. */
const apple = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const subscribed = async () =>
  (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();

export type Standing = 'on' | 'off' | 'refused' | 'install' | 'unable';

/** The devices that tell this person, and how this one stands. */
export function useDevices() {
  const { data } = useQuery({
    queryKey: ['me', 'devices'],
    queryFn: async () => {
      const { key, devices } = await call<{ key: string; devices: DeviceJ[] }>(
        'GET',
        '/v1/me/devices',
      );
      const own = able() ? await subscribed() : undefined;
      const here = own && devices.find((d) => d.endpoint === own.endpoint);
      return { key, devices, here };
    },
  });
  const standing: Standing | undefined =
    data &&
    (!able()
      ? apple() && !installed()
        ? 'install'
        : 'unable'
      : Notification.permission === 'denied'
        ? 'refused'
        : data.here
          ? 'on'
          : 'off');
  const again = { onSettled: () => client.invalidateQueries({ queryKey: ['me', 'devices'] }) };
  const start = useMutation({
    mutationFn: async () => {
      // Asked first: a browser wants it to follow the gesture at once.
      if ((await Notification.requestPermission()) !== 'granted') return;
      await navigator.serviceWorker.register('/sw.js');
      const { pushManager } = await navigator.serviceWorker.ready;
      // One made for other keys would never receive anything.
      await (await pushManager.getSubscription())?.unsubscribe();
      const subscription = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: data!.key,
      });
      await call('POST', '/v1/me/devices', { subscription, name: nameOf(navigator.userAgent) });
    },
    ...again,
  });
  const remove = useMutation({
    mutationFn: async (device: DeviceJ) => {
      await call('DELETE', `/v1/me/devices/${device.id}`);
      if (device.id === data?.here?.id) await (await subscribed())?.unsubscribe();
    },
    ...again,
  });
  return { devices: data?.devices ?? [], here: data?.here, standing, start, remove };
}

/** Whoever leaves is not told here any more. */
export async function forgetHere(): Promise<void> {
  const own = able() ? await subscribed() : undefined;
  if (!own) return;
  const { devices } = await call<{ devices: DeviceJ[] }>('GET', '/v1/me/devices');
  const here = devices.find((d) => d.endpoint === own.endpoint);
  if (here) await call('DELETE', `/v1/me/devices/${here.id}`);
  await own.unsubscribe();
}

/** What a person calls it: the browser, and what it runs on. */
export function nameOf(agent: string): string {
  const first = (of: [RegExp, string][]) => of.find(([mark]) => mark.test(agent))?.[1];
  const browser = first([
    [/Edg/, 'Edge'],
    [/OPR/, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const on = first([
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Macintosh/, 'Mac'],
    [/Linux/, 'Linux'],
  ]);
  return [browser, on].filter(Boolean).join(', ');
}
