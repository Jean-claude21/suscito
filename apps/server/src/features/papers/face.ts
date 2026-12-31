import type { Files } from '@kete/files';
import { picture } from '@kete/paper';
import type { Scoped } from '@kete/core';
import { letterhead } from './settings.ts';

/** How a company shows itself outside: its name, and its logo as it stands on its documents. */
export async function companyFace(
  tx: Scoped,
  files: Files,
): Promise<{ name: string; logo: string | null }> {
  const head = await letterhead(tx);
  const { rows } = await tx.query<{ name: string }>(
    'select name from companies where id = kete_space()',
  );
  const bytes = head.logo ? await files.bytes(tx, head.logo).catch(() => undefined) : undefined;
  const kind = bytes?.[0] === 0x89 ? 'png' : 'jpeg';
  return {
    name: head.name || rows[0]!.name,
    logo:
      bytes && picture(bytes)
        ? `data:image/${kind};base64,${Buffer.from(bytes).toString('base64')}`
        : null,
  };
}
