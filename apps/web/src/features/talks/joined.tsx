import type { Thing } from '@kete/chat';
import { type Choice, Dialog, Icon } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { type EntryJ, useCompany, useModels, useRead, useRecord } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { live, Shown } from '../base/index.ts';
import { fieldsThatCount } from '../views/index.ts';
import { useSettled } from './find.tsx';

/** As the server takes them. */
const MOST = 5;

/** The records that go with what one writes: chosen, held, then sent. */
export function useJoined() {
  const { data: models = [] } = useModels();
  const [held, hold] = useState<EntryJ[]>([]);
  const [choosing, choose] = useState(false);
  const adds: Choice[] =
    models.length && held.length < MOST
      ? [{ icon: 'table', text: t('join_record'), onClick: () => choose(true) }]
      : [];
  const things: Thing[] = held.map((r) => ({
    id: r.id,
    face: <Icon name="table" size={18} />,
    name: r.title,
    note: models.find((m) => m.id === r.model)?.name ?? '',
    onRemove: () => hold((all) => all.filter((x) => x.id !== r.id)),
  }));
  /** They leave with the message, and stay if it does not. */
  const sending =
    <S extends object>(send: (said: S & { records: string[] }) => Promise<unknown>) =>
    (said: S) =>
      send({ ...said, records: held.map((r) => r.id) }).then((sent) => {
        hold([]);
        return sent;
      });
  const picker: ReactNode = choosing && (
    <Pick
      without={held.map((r) => r.id)}
      onClose={() => choose(false)}
      onPick={(r) => {
        hold((all) => [...all, r]);
        choose(false);
      }}
    />
  );
  return { adds, things, sending, picker };
}

function Pick({
  without,
  onPick,
  onClose,
}: {
  without: string[];
  onPick(record: EntryJ): void;
  onClose(): void;
}) {
  const { data: models = [] } = useModels();
  const [text, setText] = useState('');
  const asked = useSettled(text.trim());
  const { data, isPlaceholderData } = useRead<EntryJ[]>(
    ['records', 'named', asked],
    `/search?q=${encodeURIComponent(asked)}`,
    asked.length > 1,
  );
  const found = asked.length > 1 && data?.filter((r) => !without.includes(r.id));
  return (
    <Dialog title={t('join_record')} onClose={onClose}>
      <input
        type="search"
        className="inp"
        autoComplete="off"
        aria-label={t('search_record')}
        placeholder={t('search_record')}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      {found && found.length > 0 ? (
        <ul className="rpk">
          {found.slice(0, 12).map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => onPick(r)}>
                <b>{r.title}</b>
                <i>{models.find((m) => m.id === r.model)?.name}</i>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tx" role="status">
          {t(found && !isPlaceholderData ? 'nothing_found' : 'join_record_tip')}
        </p>
      )}
    </Dialog>
  );
}

/** The records a message came with, as they are now. */
export const JoinedRecords = ({ ids }: { ids: string[] }) => (
  <ul className="rjn" aria-label={t('joined_records')}>
    {ids.map((id) => (
      <li key={id}>
        <JoinedRecord id={id} />
      </li>
    ))}
  </ul>
);

function JoinedRecord({ id }: { id: string }) {
  const { id: company } = useCompany();
  const { data, isError } = useRecord(id);
  const { data: models = [] } = useModels();
  // Neither its name nor its table: only that something is there.
  if (isError)
    return (
      <span className="rjc shut1">
        <Icon name="lock" size={16} /> {t('record_kept')}
      </span>
    );
  if (!data) return <span className="rjc">…</span>;
  const model = models.find((m) => m.id === data.model);
  const shown = model
    ? fieldsThatCount(live(model)).filter((f) => (data.values[f.key] ?? null) !== null)
    : [];
  return (
    <Link
      className="rjc"
      to="/c/$company/base/$model/$record"
      params={{ company, model: data.model, record: id }}
    >
      <span className="fi">
        <Icon name="table" size={18} />
      </span>
      <span>
        <b>{data.title}</b>
        <i>
          {model?.name}
          {shown.map((f) => (
            <span key={f.key}>
              {' · '}
              <Shown field={f} value={data.values[f.key]!} brief />
            </span>
          ))}
        </i>
      </span>
    </Link>
  );
}
