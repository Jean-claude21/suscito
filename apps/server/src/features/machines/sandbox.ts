/** A small computer that someone else keeps. It sleeps with what runs on it, and wakes the same. */
export interface Sandbox {
  create(name: string): Promise<string>;
  wake(id: string): Promise<void>;
  sleep(id: string): Promise<void>;
  /** Runs a command there. Throws unless it ends well. */
  run(id: string, command: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** Any host that keeps instances behind these few addresses. Which one is a setting, not code. */
export function httpSandbox(
  { url, key, template }: { url: string; key: string; template: string },
  call: typeof fetch = fetch,
): Sandbox {
  async function ask(method: string, path: string, body?: object, seconds = 60) {
    const answer = await call(`${url}/instances${path}`, {
      method,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(seconds * 1000),
    });
    // What the host says may repeat what was sent: only its number is kept.
    if (!answer.ok && !(method === 'DELETE' && answer.status === 404))
      throw new Error(`sandbox ${method} ${answer.status}`);
    const text = await answer.text();
    return (text ? JSON.parse(text) : {}) as { id?: string; status?: string; exit_code?: number };
  }
  async function until(id: string, status: string) {
    for (const end = Date.now() + 60_000; Date.now() < end;) {
      const now = (await ask('GET', `/${id}`)).status;
      if (now === status) return;
      if (now === 'failed') break;
      await new Promise((ok) => setTimeout(ok, 700));
    }
    throw new Error(`sandbox never ${status}`);
  }
  return {
    async create(name) {
      const { id } = await ask(
        'POST',
        '',
        {
          template,
          type: 'vm',
          region: 'eu',
          name: name.slice(0, 64),
          resources: { cpu: 2, memory: 4, disk: 4 },
          // We put it to sleep ourselves; this only counts if we no longer can.
          auto_sleep: true,
          idle_timeout_seconds: 3600,
        },
        120,
      );
      if (!id) throw new Error('sandbox without id');
      await until(id, 'running');
      return id;
    },
    async wake(id) {
      await ask('POST', `/${id}/start`);
      await until(id, 'running');
    },
    async sleep(id) {
      await ask('POST', `/${id}/sleep`);
      await until(id, 'sleeping');
    },
    async run(id, command) {
      const { exit_code } = await ask('POST', `/${id}/exec`, { command }, 180);
      if (exit_code !== 0) throw new Error(`sandbox command ended with ${exit_code}`);
    },
    async remove(id) {
      await ask('DELETE', `/${id}`);
    },
  };
}
