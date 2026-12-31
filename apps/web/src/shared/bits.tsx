import type { Bit } from './sentences.ts';

/** What left and what came: each says which by a sign, never by its colour alone. */
export const Bits = ({ bits }: { bits: Bit[] }) =>
  bits.map(({ how, text }, i) => (
    <p key={i} className="bit">
      <i aria-hidden>{how === 'out' ? '−' : '+'}</i>
      {how === 'out' ? <del>{text}</del> : <ins>{text}</ins>}
    </p>
  ));
