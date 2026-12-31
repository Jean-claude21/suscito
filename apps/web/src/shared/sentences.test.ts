import { describe, expect, it } from 'vitest';
import { sentences } from './sentences.ts';

const OLD = 'Bonjour Claire,\n\nLa table est prête. Elle vous attend depuis lundi.\n\nÀ bientôt';

describe('what moved between two texts', () => {
  it('says nothing of a text that did not move', () => {
    expect(sentences(OLD, OLD)).toEqual([]);
    // The space between two sentences is not something one reads.
    expect(sentences(OLD, OLD.replaceAll('\n\n', '\n'))).toEqual([]);
  });
  it('tells the sentences that left and came, where they are', () => {
    const now = OLD.replace('Elle vous attend depuis lundi.', 'Passez quand vous voulez.');
    expect(sentences(OLD, `${now}\nNora`)).toEqual([
      { how: 'out', text: 'Elle vous attend depuis lundi.' },
      { how: 'in', text: 'Passez quand vous voulez.' },
      { how: 'in', text: 'Nora' },
    ]);
  });
  it('leaves the number with its line, and a quoted sentence in one', () => {
    const now = '1. Lire.\n2. Écrire « Pose comprise. » à la fin. Signer.';
    expect(sentences('1. Lire.', now).map((b) => b.text)).toEqual([
      '2. Écrire « Pose comprise. » à la fin.',
      'Signer.',
    ]);
  });
  it('keeps one of two equal sentences when only one left', () => {
    expect(sentences('Oui. Non. Oui.', 'Oui. Oui.')).toEqual([{ how: 'out', text: 'Non.' }]);
    expect(sentences('Oui. Oui.', 'Oui.')).toEqual([{ how: 'out', text: 'Oui.' }]);
  });
  it('goes from nothing, to nothing, and through a very long text', () => {
    expect(sentences('', 'Oui.')).toEqual([{ how: 'in', text: 'Oui.' }]);
    expect(sentences('Oui.', '')).toEqual([{ how: 'out', text: 'Oui.' }]);
    const long = (last: string) =>
      [...Array.from({ length: 3000 }, (_, i) => `N ${i}.`), last].join(' ');
    expect(sentences(`Un. ${long('Fin.')}`, `Deux. ${long('Bout.')}`)).toEqual([
      { how: 'out', text: 'Un.' },
      { how: 'out', text: 'Fin.' },
      { how: 'in', text: 'Deux.' },
      { how: 'in', text: 'Bout.' },
    ]);
  });
});
