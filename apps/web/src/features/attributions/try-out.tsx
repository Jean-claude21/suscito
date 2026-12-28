import type { Field, Value, Values } from '@kete/base';
import {
  Button,
  Dialog,
  Field as Labelled,
  FormError,
  Icon,
  Loading,
  Problem,
  Seg,
} from '@kete/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { type AttributionJ, call, useCompany, useDo, useTrials } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { fullDate, t, when } from '../../i18n/index.ts';
import { Input } from '../base/index.ts';

type Way = 'case' | 'record' | 'example' | 'now';
type Given = { case: string } | { record: string } | { facts: { name: string; values: Values }[] };

/** Has the work done for real, from here to the end, with nothing leaving nor staying. */
export function TryOut({ of, onClose }: { of: AttributionJ; onClose(): void }) {
  const { data, error, refetch } = useTrials(of.id);
  return (
    <Dialog title={t('try_out')} onClose={onClose}>
      {error ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : data ? (
        <Choose of={of} known={data} onClose={onClose} />
      ) : (
        <Loading />
      )}
    </Dialog>
  );
}

function Choose({
  of,
  known: { examples, trials },
  onClose,
}: {
  of: AttributionJ;
  known: NonNullable<ReturnType<typeof useTrials>['data']>;
  onClose(): void;
}) {
  const { id: company } = useCompany();
  const { factName } = useTeam();
  const go = useNavigate();
  const { facts, mode, start } = of.definition.wake;
  const ways: [Way, string][] = [
    ...(examples.length ? [['case', t('try_case')] as [Way, string]] : []),
    ...(start?.on === 'record' ? [['record', t('try_record')] as [Way, string]] : []),
    ...(start?.on === 'time' ? [['now', t('try_now')] as [Way, string]] : []),
    ...(facts.length ? [['example', t('try_example')] as [Way, string]] : []),
  ];
  const [way, setWay] = useState<Way>(ways[0]![0]);
  const [held, hold] = useState(examples[0]?.id ?? '');
  const [record, setRecord] = useState<Value>();
  const [one, setOne] = useState(facts[0] ?? '');
  const [written, write] = useState<Record<string, Values>>({});
  const asked = mode === 'all' ? facts : [one];
  const run = useDo<Given | object, { case: string }>(
    (path, given) => call('POST', `${path}/attributions/${of.id}/trials`, given),
    { then: ['trials', 'requests'], quiet: true },
  );
  const send = (e: FormEvent) => {
    e.preventDefault();
    const given =
      way === 'case'
        ? { case: held }
        : way === 'record'
          ? { record: record as string }
          : way === 'example'
            ? { facts: asked.map((name) => ({ name, values: written[name] ?? {} })) }
            : {};
    run.mutate(given, {
      onSuccess: (made) =>
        void go({ to: '/c/$company/cases/$case', params: { company, case: made.case } }),
    });
  };
  return (
    <>
      <form className="ed" onSubmit={send}>
        <p className="tx">{t('try_out_tip')}</p>
        {ways.length > 1 && (
          <Seg name={t('try_with')} value={way} onChange={setWay} options={ways} />
        )}
        {way === 'case' && (
          <Labelled label={t('try_which_case')}>
            <select className="inp" value={held} onChange={(e) => hold(e.target.value)}>
              {examples.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {when(c.at)}
                </option>
              ))}
            </select>
          </Labelled>
        )}
        {way === 'record' && start?.on === 'record' && (
          <Input
            field={
              {
                kind: 'link',
                key: 'record',
                label: t('try_which_record'),
                model: start.model,
                multiple: false,
                required: true,
              } as Field
            }
            value={record}
            onChange={setRecord}
          />
        )}
        {way === 'example' && (
          <>
            {mode === 'any' && facts.length > 1 && (
              <Labelled label={t('try_which_fact')}>
                <select className="inp" value={one} onChange={(e) => setOne(e.target.value)}>
                  {facts.map((f) => (
                    <option key={f} value={f}>
                      {factName(f)}
                    </option>
                  ))}
                </select>
              </Labelled>
            )}
            {asked.map((f) => (
              <Example
                key={f}
                fact={f}
                titled={asked.length > 1}
                values={written[f] ?? {}}
                onChange={(values) => write({ ...written, [f]: values })}
              />
            ))}
          </>
        )}
        <FormError error={run.error} />
        <div className="row">
          <Button
            type="submit"
            kind="pri"
            busy={run.isPending}
            disabled={way === 'record' && !record}
          >
            {t('try_go')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
      {trials.length > 0 && (
        <section className="trs">
          <h3>{t('trials_before')}</h3>
          {trials.map((c) => (
            <Link
              key={c.id}
              className="lnk"
              to="/c/$company/cases/$case"
              params={{ company, case: c.id }}
            >
              <Icon name="eye" size={14} />
              <span>{c.title}</span>
              <time dateTime={c.created} title={fullDate(c.created)}>
                {when(c.created)}
              </time>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}

/** What enters, written by hand: the same fields as when it comes by itself. */
function Example({
  fact,
  titled,
  values,
  onChange,
}: {
  fact: string;
  titled: boolean;
  values: Values;
  onChange(values: Values): void;
}) {
  const { factName, work } = useTeam();
  const field = (key: string, label: string, more: object = {}) =>
    ({ kind: 'text', key, label, format: 'plain', long: false, required: true, ...more }) as Field;
  const fields: Field[] =
    fact === 'message'
      ? [
          field('from', t('message_from')),
          field('subject', t('field_subject'), { required: false }),
          field('text', t('message_text'), { long: true }),
        ]
      : ((work!.attributions.find((a) => a.definition.result.fact === fact)?.definition.result
          .fields ??
          work!.actions.find((a) => `${a.name}_done` === fact)?.fields ??
          []) as Field[]);
  return (
    <>
      {titled && <h3>{factName(fact)}</h3>}
      {fields.map((f) => (
        <Input
          key={f.key}
          field={f}
          plain={fact === 'message'}
          value={values[f.key]}
          onChange={(value) => {
            const rest = Object.fromEntries(Object.entries(values).filter(([k]) => k !== f.key));
            onChange(value === undefined ? rest : { ...rest, [f.key]: value });
          }}
        />
      ))}
    </>
  );
}
