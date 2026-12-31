// The pieces an agent puts there, drawn with what this application lends them.
import { answered, Asked, type Lend, Shown as ShownPiece } from '@kete/intelligent-ui';
import type { Piece } from '@kete/pieces';
import { Button } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { drafts } from '../../shared/keep.ts';
import { Input, Shown } from '../base/index.ts';

function useLend(ask?: Lend['ask']): Lend {
  const { id: company, path } = useCompany();
  return {
    input: (field, value, onChange) => <Input field={field} value={value} onChange={onChange} />,
    value: (field, value) => <Shown field={field} value={value} />,
    picture: (file) => `${path}/files/${file}`,
    open: ({ kind, id, model }, label) =>
      kind === 'case' ? (
        <Link to="/c/$company/cases/$case" params={{ company, case: id }}>
          {label}
        </Link>
      ) : kind === 'request' ? (
        <Link to="/c/$company/requests/$request" params={{ company, request: id }}>
          {label}
        </Link>
      ) : (
        model && (
          <Link to="/c/$company/base/$model/$record" params={{ company, model, record: id }}>
            {label}
          </Link>
        )
      ),
    ask,
  };
}

/** Something to look at in a conversation; `value`: as someone answered it. */
export function PieceShown({
  piece,
  value,
  ask,
}: {
  piece: Piece;
  value?: unknown;
  /** Where it stands, one can say something. */
  ask?: Lend['ask'];
}) {
  const lend = useLend(ask);
  return <ShownPiece piece={value === undefined ? piece : answered(piece, value)} lend={lend} />;
}

/** A question answered by filling or correcting a piece, or in one's own words. */
export function PieceAsked({
  id,
  piece,
  busy,
  onSend,
}: {
  id: string;
  piece: Piece;
  busy: boolean;
  onSend(answer: { piece: unknown } | { text: string }): void;
}) {
  const lend = useLend();
  const [words, setWords] = useState<string>();
  const key = `piece:${id}`;
  if (words !== undefined) {
    const send = (e: FormEvent) => {
      e.preventDefault();
      if (words.trim()) onSend({ text: words });
    };
    return (
      <form className="ed" onSubmit={send}>
        <textarea
          className="inp"
          rows={3}
          autoFocus
          aria-label={t('your_answer')}
          placeholder={t('your_answer')}
          value={words}
          onChange={(e) => setWords(e.target.value)}
        />
        <div className="row">
          <Button type="submit" kind="pri" busy={busy} disabled={!words.trim()}>
            {t('answer')}
          </Button>
          <Button kind="gh" onClick={() => setWords(undefined)}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    );
  }
  return (
    <Asked
      piece={piece}
      lend={lend}
      busy={busy}
      draft={drafts.read(key)}
      onDraft={(text) => drafts.write(key, text)}
      onSend={(version) => onSend({ piece: version })}
    >
      <Button kind="gh" onClick={() => setWords('')}>
        {t('answer_in_words')}
      </Button>
    </Asked>
  );
}
