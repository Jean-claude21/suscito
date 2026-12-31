import type { serve } from '@hono/node-server';
import { WebSocketServer } from 'ws';
/** A line kept open: what was heard is sent, and a sign of life now and then, from memory only. */
export async function pump(
  stream: { aborted: boolean; closed: boolean; writeSSE(m: { data: string }): Promise<void> },
  queue: string[],
  onWait: (wake: () => void) => void,
) {
  await stream.writeSSE({ data: 'hello' });
  while (!stream.aborted && !stream.closed) {
    const next = queue.shift();
    if (next === 'leave') return;
    if (next) {
      await stream.writeSSE({ data: next });
      continue;
    }
    let timer: NodeJS.Timeout | undefined;
    await new Promise<void>((ok) => {
      onWait(ok);
      timer = setTimeout(() => {
        queue.push('alive');
        ok();
      }, 25_000);
    });
    clearTimeout(timer);
  }
}

/** The other lines, that carry both ways: what `serve` needs to open them. */
export const twoWays = () =>
  // The two libraries describe the same thing in types that do not quite meet.
  ({
    server: new WebSocketServer({ noServer: true, maxPayload: 2 ** 16 }),
  }) as unknown as NonNullable<Parameters<typeof serve>[0]['websocket']>;
