import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';

export class RpcError extends Error {
  readonly code: number;
  readonly data: unknown;
  constructor(code: number, message: string, data?: unknown) {
    super(message);
    this.code = code;
    this.data = data;
    this.name = 'RpcError';
  }
}

type Params = Record<string, unknown>;
interface Handlers {
  /** The other side asks something and waits. Undefined: we do not offer it. */
  asked(method: string, params: Params): unknown;
  told(method: string, params: Params): void;
}

/** JSON-RPC over lines of text, both ways: what the protocol runs on. */
export function connect(input: Readable, output: Writable, handlers: Handlers) {
  let last = 0;
  let closed: Error | undefined;
  const waiting = new Map<number, { ok(value: unknown): void; ko(error: Error): void }>();
  const send = (message: Params) => {
    if (!closed) output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  };
  output.on('error', (error) => close(error));

  createInterface({ input }).on('line', (line) => {
    let m: Params;
    try {
      m = JSON.parse(line) as Params;
    } catch {
      return; // Noise a program prints beside the protocol.
    }
    const params = (m.params ?? {}) as Params;
    if (typeof m.method === 'string') {
      if (m.id === undefined) return handlers.told(m.method, params);
      const result = handlers.asked(m.method, params);
      return send(
        result === undefined
          ? { id: m.id, error: { code: -32601, message: 'not offered' } }
          : { id: m.id, result },
      );
    }
    const wait = waiting.get(m.id as number);
    if (!wait) return;
    waiting.delete(m.id as number);
    const error = m.error as { code: number; message: string; data?: unknown } | undefined;
    if (error) wait.ko(new RpcError(error.code, error.message, error.data));
    else wait.ok(m.result);
  });

  function close(error: Error) {
    closed ??= error;
    for (const { ko } of waiting.values()) ko(closed);
    waiting.clear();
  }

  return {
    call: <T>(method: string, params: Params) =>
      new Promise<T>((ok, ko) => {
        if (closed) return ko(closed);
        waiting.set(++last, { ok: ok as (value: unknown) => void, ko });
        send({ id: last, method, params });
      }),
    close,
  };
}
