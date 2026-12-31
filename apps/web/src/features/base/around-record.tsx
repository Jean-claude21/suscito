// What stands under the values of a record: its files, and the records that lead to it.
import { Button, FileTiles, Icon, IconButton, Part, Sure, tell } from '@kete/ui';
import { isFrozen } from '@kete/base/form';
import type { Values } from '@kete/base';
import { Link, useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import {
  call,
  cardOf,
  client,
  type EntryJ,
  type ModelJ,
  useCompany,
  useDo,
  useFilesOn,
  useLinked,
  useModels,
  useRecords,
  useSend,
} from '../../shared/api.ts';
import { told, useTold } from './values.tsx';
import { t, when } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { useTeam } from '../../shared/team.tsx';
import { RecordForm } from './record-form.tsx';

/** As many files as one wants, without a field for them. */
export function Joined({ record, model }: { record: EntryJ; model: ModelJ }) {
  const { id: company, path } = useCompany();
  const mayWork = useMay().write(model.id);
  const { nameOf } = useTeam();
  const place = `joined:${record.id}`;
  const { data: files = [] } = useFilesOn([place]);
  const send = useSend(place);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [leaving, leave] = useState<{ id: string; name: string }>();
  const remove = useDo<string>((at, id) => call('DELETE', `${at}/files/${id}?on=${place}`), {
    then: ['files'],
  });
  const take = async (given: File[]) => {
    setBusy(given.length);
    for (const f of given) await send(f).catch((error: unknown) => tell(error as Error));
    await client.invalidateQueries({ queryKey: [company, 'files'] });
    setBusy(0);
  };
  const frozen = isFrozen(model.freeze, record.values);
  if (!mayWork && !files.length) return null;
  return (
    <Part
      level="h2"
      title={t('joined_files')}
      count={files.length}
      action={
        mayWork && (
          <Button icon="clip" busy={busy > 0} onClick={() => picker.current!.click()}>
            {busy ? t('sending_files', { n: busy }) : t('join_file')}
          </Button>
        )
      }
    >
      {files.length ? (
        <FileTiles
          files={files.map((f) => cardOf(path, f))}
          first={12}
          note={(card) => {
            const f = files.find((x) => x.id === card.id)!;
            return `${nameOf(f.actor)} · ${when(f.at)}`;
          }}
          act={(card) =>
            mayWork &&
            !frozen && (
              <IconButton
                small
                icon="x"
                name={t('remove_named', { name: card.name })}
                onClick={() => leave(card)}
              />
            )
          }
        />
      ) : (
        <p className="tx">{t('no_joined')}</p>
      )}
      <input
        ref={picker}
        type="file"
        hidden
        multiple
        aria-label={t('join_file')}
        onChange={(e) => {
          const given = [...(e.target.files ?? [])];
          e.target.value = '';
          if (given.length) void take(given);
        }}
      />
      {leaving && (
        <Sure
          title={t('remove_named_sure', { name: leaving.name })}
          text={t('remove_joined_tip')}
          action={t('remove')}
          onClose={() => leave(undefined)}
          onYes={() => remove.mutate(leaving.id, { onSuccess: () => leave(undefined) })}
        />
      )}
    </Part>
  );
}

type Making = { model: ModelJ; given: Values };

/** The records that lead to this one, and a way to make another. */
export function LinkedRecords({ record }: { record: EntryJ }) {
  const { id: company } = useCompany();
  const may = useMay();
  const { data: models = [] } = useModels();
  const { data = [] } = useLinked(record.id);
  const go = useNavigate();
  const [making, make] = useState<Making>();
  const groups = data.flatMap((g) => {
    const model = models.find((m) => m.id === g.model);
    const field = model?.fields.find((f) => f.key === g.key);
    if (!model || !field) return [];
    // Said by its field too when a model leads here in several ways.
    const several = data.filter((o) => o.model === g.model).length > 1;
    const add =
      !g.column && may.write(g.model) && field.kind === 'link'
        ? () => make({ model, given: { [g.key]: field.multiple ? [record.id] : record.id } })
        : undefined;
    return [
      {
        ...g,
        id: `${g.model} ${g.key}`,
        name: several ? `${model.name} · ${field.label}` : model.name,
        add,
      },
    ];
  });
  const filled = groups.filter((g) => g.count > 0);
  const empty = groups.filter((g) => !g.count && g.add);
  if (!filled.length && !empty.length) return null;
  return (
    <>
      {filled.map((g) => (
        <Part
          key={g.id}
          level="h2"
          title={g.name}
          count={g.count}
          action={
            g.add && (
              <Button kind="gh" icon="plus" onClick={g.add}>
                {t('create')}
                <span className="sr"> {g.name}</span>
              </Button>
            )
          }
        >
          <Group group={g} record={record.id} />
        </Part>
      ))}
      {empty.length > 0 && (
        <div className="row">
          <span className="tx">{t('no_linked')}</span>
          {empty.map((g) => (
            <Button key={g.id} icon="plus" onClick={g.add}>
              {g.name}
            </Button>
          ))}
        </div>
      )}
      {making && (
        <RecordForm
          model={making.model}
          given={making.given}
          onClose={() => make(undefined)}
          onDone={(id) =>
            void go({
              to: '/c/$company/base/$model/$record',
              params: { company, model: making.model.id, record: id },
            })
          }
        />
      )}
    </>
  );
}

function Group({
  group: g,
  record,
}: {
  group: {
    model: string;
    key: string;
    column?: string;
    count: number;
    records: { id: string; title: string; number?: string }[];
  };
  record: string;
}) {
  const { id: company } = useCompany();
  const [all, showAll] = useState(false);
  const said = useTold();
  const list = useRecords(
    {
      model: g.model,
      where: [{ field: g.key, is: 'any', value: [record] }],
      order: { by: 'created', down: true },
    },
    all,
  );
  const records = (all && list.data?.pages.flatMap((p) => p.records)) || g.records;
  const more = g.count - records.length;
  return (
    <>
      <ul className="lkd">
        {records.map((r) => (
          <li key={r.id}>
            <Link
              to="/c/$company/base/$model/$record"
              params={{ company, model: g.model, record: r.id }}
            >
              <span>{'values' in r ? said(r) : told(r)}</span>
              <Icon name="right" size={14} />
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 &&
        (g.column ? (
          <p className="tx">{t('and_others', { n: more })}</p>
        ) : (
          <button
            type="button"
            className="lnk"
            disabled={list.isFetching}
            onClick={() => (all ? void list.fetchNextPage() : showAll(true))}
          >
            {t('see_all')}
          </button>
        ))}
    </>
  );
}
