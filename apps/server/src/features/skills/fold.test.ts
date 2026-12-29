import type { Entry } from '@kete/files';
import { unpack } from '@kete/files';
import { zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { folded, headed, MOST } from './fold.ts';
import { createLinks } from './link.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const entry = (path: string, text = 'x'): Entry => ({ path, bytes: bytes(text) });
const coded = (code: string) => expect.objectContaining({ code });
const SKILL = `---
name: trade-fair
description: >
  Use it when a stand is prepared:
  its size, what to show.
license: free
---

# Prepare a stand

1. Read \`references/sizes.md\``;

describe('a skill in its folder', () => {
  it('reads its head, its method and what goes with it, and leaves aside what is hidden', () => {
    const folder = {
      'main/trade-fair/SKILL.md': bytes(SKILL),
      'main/trade-fair/references/sizes.md': bytes('3 by 2'),
      'main/trade-fair/labels.py': bytes('print(1)'),
      'main/trade-fair/.git/config': bytes('no'),
      'main/README.md': bytes('about all'),
      '__MACOSX/main/x': bytes('no'),
    };
    const found = folded(unpack(zipSync(folder), MOST));
    expect(found).toMatchObject({
      name: 'Trade fair',
      about: 'Use it when a stand is prepared: its size, what to show.',
      text: '# Prepare a stand\n\n1. Read `references/sizes.md`',
    });
    expect('documents' in found && found.documents.map((d) => d.path)).toEqual([
      'references/sizes.md',
      'labels.py',
    ]);
  });

  it('takes the only text there is, and names it as it can', () => {
    expect(folded([entry('how-to-greet.md', 'Say hello.')])).toMatchObject({
      name: 'How to greet',
      about: '',
      text: 'Say hello.',
    });
    expect(folded([entry('a.md', '\ufeff# Greet **well**\r\n\r\nSay hello.')])).toMatchObject({
      name: 'Greet well',
      text: '# Greet **well**\n\nSay hello.',
    });
    expect(() => folded([entry('a.md'), entry('b.md')])).toThrow(coded('skill_several_texts'));
    expect(() => folded([entry('a.pdf')])).toThrow(coded('skill_not_there'));
    expect(() => folded([{ path: 'SKILL.md', bytes: Uint8Array.of(0, 1, 2) }])).toThrow(
      coded('skill_unreadable'),
    );
  });

  it('offers to choose when there are several', () => {
    const entries = [
      entry('k/one/SKILL.md', SKILL),
      entry('k/two/skill.md', '# Two'),
      entry('k/two/a.txt'),
    ];
    expect(folded(entries)).toEqual({
      several: [
        { path: 'k/one/', name: 'Trade fair', about: expect.stringContaining('stand') },
        { path: 'k/two/', name: 'Two', about: '' },
      ],
    });
    expect(folded(entries, { where: 'k/two/' })).toMatchObject({
      name: 'Two',
      documents: [{ path: 'a.txt' }],
    });
    expect(() => folded(entries, { where: 'k/three/' })).toThrow(coded('skill_not_there'));
  });

  it('reads the heads people really write', () => {
    const about = (line: string) => headed(`---\nname: x\n${line}\n---\nDo.`, '').about;
    expect(about(`description: "Say \\"yes\\": always"`)).toBe('Say "yes": always');
    expect(about(`description: 'It''s here'`)).toBe("It's here");
    expect(about('description: one line\n  and its end')).toBe('one line and its end');
    expect(about('description: |\n  a\n  b\nmetadata:\n  description: no')).toBe('a\nb');
    expect(headed('---\nname: preparer-un-salon\n---\n# Préparer un salon', '').name).toBe(
      'Préparer un salon',
    );
    expect(headed('---\nnot a head', 'Called').text).toBe('---\nnot a head');
  });

  it('refuses what is too large or no archive, whatever it says', () => {
    const many = Object.fromEntries(
      Array.from({ length: MOST.files + 1 }, (_, i) => [`${i}.txt`, bytes('x')]),
    );
    expect(() => unpack(zipSync(many), MOST)).toThrow(coded('folder_too_large'));
    expect(() => unpack(zipSync({ a: new Uint8Array(MOST.bytes + 1) }), MOST)).toThrow(
      coded('folder_too_large'),
    );
    expect(() => unpack(Uint8Array.of(0x50, 0x4b, 3, 4), MOST)).toThrow(coded('folder_unreadable'));
  });
});

describe('a skill at the end of a link', () => {
  const files: Record<string, string> = {
    'skills/fair/SKILL.md': SKILL,
    'skills/fair/references/sizes.md': '3 by 2',
    'skills/other/SKILL.md': '# Other',
    'README.md': 'All of them',
  };
  const asked: string[] = [];
  const fetchSkill = createLinks(async (to) => {
    const url = String(to);
    asked.push(url);
    if (url.startsWith('https://api.github.com/repos/some/repo/git/trees/'))
      return Response.json({
        tree: Object.entries(files).map(([path, text]) => ({
          path,
          type: 'blob',
          size: text.length,
        })),
      });
    const raw = /^https:\/\/raw\.githubusercontent\.com\/some\/repo\/[^/]+\/(.+)$/.exec(url);
    if (raw) return new Response(files[raw[1]!]);
    if (url === 'https://a.test/turn')
      return new Response(null, { status: 302, headers: { location: '/greet.md' } });
    if (url === 'https://a.test/round')
      return new Response(null, { status: 302, headers: { location: '/round' } });
    if (url === 'https://a.test/greet.md') return new Response('Say hello.');
    if (url === 'https://a.test/kit') return new Response(zipSync({ 'SKILL.md': bytes(SKILL) }));
    if (url === 'https://a.test/page')
      return new Response('<html>', { headers: { 'content-type': 'text/html' } });
    return new Response('', { status: 404 });
  });
  const paths = async (link: string, where?: string) =>
    (await fetchSkill(link, where)).map((e) => e.path);

  it('takes one folder of a repository, and only it', async () => {
    const whole = ['skills/fair/SKILL.md', 'skills/fair/references/sizes.md'];
    expect(await paths('https://github.com/some/repo/tree/main/skills/fair')).toEqual(whole);
    expect(await paths('https://github.com/some/repo/blob/main/skills/fair/SKILL.md')).toEqual(
      whole,
    );
    // Several: their heads first, then the one chosen.
    asked.splice(0);
    expect(await paths('https://github.com/some/repo')).toEqual([
      'skills/fair/SKILL.md',
      'skills/other/SKILL.md',
    ]);
    expect(asked[0]).toContain('/trees/HEAD?');
    expect(await paths('https://github.com/some/repo', 'skills/fair/')).toEqual(whole);
  });

  it('takes a text or an archive, where it moved too, and says why it cannot', async () => {
    expect(await paths('https://a.test/turn')).toEqual(['turn.md']);
    expect(await paths('https://a.test/kit')).toEqual(['SKILL.md']);
    for (const [link, code] of [
      ['https://a.test/round', 'link_closed'],
      ['https://a.test/none.md', 'link_closed'],
      ['https://a.test/page', 'skill_not_there'],
      ['https://github.com/some', 'skill_not_there'],
      ['no link', 'link_unreadable'],
    ] as const)
      await expect(fetchSkill(link)).rejects.toEqual(coded(code));
  });
});
