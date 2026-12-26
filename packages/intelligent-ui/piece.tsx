import type { Field, Value } from '@kete/base';
import { Chart } from '@kete/displays';
import type { Given, Piece, PieceOf } from '@kete/pieces';
import { Button } from '@kete/ui';
import { Component, type FormEvent, type ReactNode, useState } from 'react';
import { Choices, Slots, Steps } from './choose.tsx';
import { Picture } from './picture.tsx';
import { Points } from './points.tsx';
import { measured, Table } from './table.tsx';
import { t } from './texts.ts';
import { complete, first, type Version } from './version.ts';

/** What only the application knows how to draw. */
export interface Lend {
  /** A field being filled. */
  input(
    field: Field,
    value: Value | undefined,
    onChange: (v: Value | undefined) => void,
  ): ReactNode;
  /** A value being read. */
  value(field: Field, value: Value | undefined): ReactNode;
  /** The address of a picture. */
  picture(file: string): string;
  /** Leads to something of the application, named so. */
  open?(about: NonNullable<Point['about']>, label: string): ReactNode;
  /** Says it for the person, where the piece stands. Without it, nothing can be asked. */
  ask?: { done(text: string): boolean; send(text: string): Promise<unknown> } | undefined;
}
type Point = PieceOf<'points'>['points'][number];
export interface PieceProps {
  piece: Piece;
  lend: Lend;
}

/** Something an agent put there, to be looked at. */
export const Shown = ({ piece, lend }: PieceProps) => (
  <Safe>
    <section className="pi" aria-label={piece.title}>
      <Head piece={piece} />
      <Body piece={piece} lend={lend} version={first(piece)} />
    </section>
  </Safe>
);

/** Something to fill or correct in place, then give back. */
export function Asked({
  piece,
  lend,
  busy,
  onSend,
  draft,
  onDraft,
  children,
}: PieceProps & {
  busy: boolean;
  onSend(version: Version): void;
  /** What was being made of it: kept by the application. */
  draft: string;
  onDraft(text: string): void;
  /** Beside the button that gives it back. */
  children?: ReactNode;
}) {
  const [version, setVersion] = useState<Version>(() => read(draft) ?? first(piece));
  const [touched, touch] = useState(() => read(draft) !== undefined);
  const change = (next: Version) => {
    setVersion(next);
    touch(true);
    onDraft(JSON.stringify(next));
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (complete(piece, version)) onSend(version);
  };
  return (
    <Safe>
      <form className="pi" aria-label={piece.title} onSubmit={send}>
        <Head piece={piece} />
        <Body piece={piece} lend={lend} version={version} onChange={change} />
        {touched && !['choices', 'slots'].includes(piece.kind) && (
          <p className="pi-y">
            <span role="status">{t('yours')}</span>
            <button
              type="button"
              className="lnk"
              onClick={() => {
                setVersion(first(piece));
                touch(false);
                onDraft('');
              }}
            >
              {t('as_given')}
            </button>
          </p>
        )}
        <div className="row">
          <Button type="submit" kind="pri" busy={busy} disabled={!complete(piece, version)}>
            {t('send')}
          </Button>
          {children}
        </div>
      </form>
    </Safe>
  );
}
function read(draft: string): Version | undefined {
  try {
    return draft ? (JSON.parse(draft) as Version) : undefined;
  } catch {
    return undefined;
  }
}

const Head = ({ piece: { title, note } }: { piece: Piece }) => (
  <>
    {title && <h4>{title}</h4>}
    {note && <p className="tx">{note}</p>}
  </>
);

function Body({
  piece,
  lend,
  version,
  onChange,
}: PieceProps & { version: Version; onChange?: (next: Version) => void }) {
  switch (piece.kind) {
    case 'form':
      return <Form {...{ piece, lend, onChange }} version={version as Given['form']} />;
    case 'choices':
      return (
        <Choices
          {...{ piece, onChange }}
          version={version as string[]}
          picture={(f) => lend.picture(f)}
        />
      );
    case 'table':
      return <Table {...{ piece, onChange }} version={version as Given['table']} />;
    case 'steps':
      return <Steps {...{ piece, onChange }} version={version as string[]} />;
    case 'slots':
      return <Slots {...{ piece, onChange }} version={version as string} />;
    case 'picture':
      return (
        <Picture
          {...{ piece, onChange }}
          version={version as Given['picture']}
          source={lend.picture(piece.file)}
        />
      );
    case 'text': {
      const text = version as string;
      return onChange ? (
        <textarea
          className="inp"
          aria-label={piece.title ?? t('your_text')}
          rows={Math.min(18, Math.max(4, text.split('\n').length + Math.floor(text.length / 90)))}
          maxLength={20_000}
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <p className="said">{text}</p>
      );
    }
    case 'chart':
      return <Drawn piece={piece} />;
    case 'points':
      return <Points piece={piece} lend={lend} />;
    default:
      return <p className="tx">{t('unreadable')}</p>;
  }
}

function Form({
  piece,
  lend,
  version,
  onChange,
}: PieceProps & {
  piece: PieceOf<'form'>;
  version: Given['form'];
  onChange?: ((next: Version) => void) | undefined;
}) {
  if (!onChange)
    return (
      <dl className="pi-v">
        {piece.fields.map((f) => (
          <div key={f.key}>
            <dt>{f.label}</dt>
            <dd>{lend.value(f, version[f.key])}</dd>
          </div>
        ))}
      </dl>
    );
  return (
    <div className="ed">
      {piece.fields.map((f) => (
        <div key={f.key}>
          {lend.input(f, version[f.key], (v) => {
            const next = { ...version };
            if (v === undefined) delete next[f.key];
            else next[f.key] = v;
            onChange(next);
          })}
        </div>
      ))}
    </div>
  );
}

const Drawn = ({ piece }: { piece: PieceOf<'chart'> }) => (
  <Chart
    name={piece.title ?? piece.series.map((s) => s.name).join(', ')}
    bars={piece.labels.map((label, i) => ({
      key: label,
      label,
      parts: piece.series.map((s) => s.values[i] ?? null),
    }))}
    series={piece.series.map((s, i) => ({ key: s.name, label: s.name, colour: i }))}
    // Given as they are: nothing says that they may be added up.
    measure={{ of: 'average', field: 'value' }}
    field={measured(piece)}
    along={piece.along === 'time'}
    line={piece.line}
  />
);

/** A piece that is broken, or from a newer version, never takes the conversation with it. */
class Safe extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    return this.state.broken ? <p className="tx">{t('unreadable')}</p> : this.props.children;
  }
}
