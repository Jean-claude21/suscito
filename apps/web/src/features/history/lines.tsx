// One thing that happened, in one sentence: who, what, for whom, with whose agreement.
import type { Effect, Value } from '@kete/base';
import { Button, Icon, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { type ChangeJ, type Json, type ModelJ, useCompany, useModels } from '../../shared/api.ts';
import { clock, fullDate, has, t } from '../../i18n/index.ts';
import { useMay } from '../../shared/rights.ts';
import { AUTO, Face, useTeam } from '../../shared/team.tsx';
import { Shown, useUndo } from '../base/index.ts';
import { Decider, Effects, Settled } from '../requests/index.ts';
import type { PastJ } from './data.ts';
import { settingText } from './settings.tsx';

type EffectJ = Json<Effect>;
type SentJ = Extract<PastJ, { kind: 'sent' }>['sent'];
const titleOf = (e: EffectJ) =>
  e.on === 'model'
    ? ((e.after ?? e.before)?.name ?? '')
    : String((e.after ?? e.before)?.values.title ?? '');
const doneTo = (e: EffectJ) => (!e.before ? 'made' : !e.after ? 'removed' : 'changed');

/** The name of what was changed, with the way to it while it is there. */
function Target({ effect, model }: { effect: EffectJ; model?: ModelJ | undefined }) {
  const { id: company } = useCompany();
  const title = titleOf(effect);
  if (effect.on === 'model' || !effect.after || !model) return <b>{title}</b>;
  return (
    <Link
      className="lnk"
      to="/c/$company/base/$model/$record"
      params={{ company, model: effect.model, record: effect.id }}
    >
      {title}
    </Link>
  );
}

/** What a change did, said without who. */
export function WhatChanged({ change, then }: { change: ChangeJ; then?: boolean }) {
  const { data: models } = useModels();
  const { effects, via } = change;
  const [first] = effects;
  if (!first) return <>{t('did_nothing')}</>;
  const model = first.on === 'record' ? models?.find((m) => m.id === first.model) : undefined;
  if (effects.length > 1) {
    const one = effects.every(
      (e) => e.on === first.on && (e.on === 'model' || e.model === (first as typeof e).model),
    );
    const kind = effects.every((e) => doneTo(e) === doneTo(first)) ? doneTo(first) : 'changed';
    return (
      <>
        {t(`did_many_${kind}`, { n: effects.length })}
        {one && model && <i className="of"> {model.name}</i>}
      </>
    );
  }
  const did =
    first.on === 'model'
      ? t(`did_table_${doneTo(first)}`)
      : via === 'back' && !then
        ? t('did_put_back')
        : t(`did_${doneTo(first)}`);
  return (
    <>
      {did} <Target effect={first} model={model} />
      {model && <i className="of"> {model.name}</i>}
    </>
  );
}

/** Up to two values, before and after. `back`: the way it goes when it is taken back. */
export function Was({
  effect,
  model,
  only,
  back,
}: {
  effect: EffectJ;
  model: ModelJ | undefined;
  only?: string[] | undefined;
  back?: boolean;
}) {
  if (effect.on !== 'record' || !effect.before || !effect.after || !model) return null;
  const [from, to] = [effect.before.values, effect.after.values];
  const fields = model.fields.filter(
    (f) =>
      !f.archived &&
      (only ? only.includes(f.key) : JSON.stringify(from[f.key]) !== JSON.stringify(to[f.key])),
  );
  const values = (f: { key: string }) =>
    back ? [to[f.key], from[f.key]] : [from[f.key], to[f.key]];
  return (
    <>
      {fields.slice(0, 2).map((f) => {
        const [old, now] = values(f) as [Value | undefined, Value | undefined];
        return (
          <span key={f.key} className="was">
            {f.label} :{' '}
            <del>
              <Shown field={f} value={old} brief />
            </del>
            <Icon name="arrow" size={12} />
            <span>
              <Shown field={f} value={now} brief />
            </span>
          </span>
        );
      })}
      {fields.length > 2 && (
        <span className="was">{t('and_fields', { n: fields.length - 2 })}</span>
      )}
    </>
  );
}

/** What left: a message, or something done in a service. */
export function WhatLeft({ sent }: { sent: SentJ }) {
  const { id: company } = useCompany();
  const what =
    sent.name === 'use_tool'
      ? t('did_use', { service: sent.to ?? '', tool: sent.about ?? '' })
      : t('did_send', { to: sent.to ?? '' });
  return (
    <>
      {what}
      <span className="was">
        <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: sent.case }}>
          {sent.name !== 'use_tool' && sent.about ? sent.about : sent.caseTitle}
        </Link>
        {sent.unsure && <span className="warn">{t('did_unsure')}</span>}
      </span>
    </>
  );
}

const Line = ({
  face,
  at,
  children,
  act,
}: {
  face: ReactNode;
  at: string;
  children: ReactNode;
  act?: ReactNode;
}) => (
  <li>
    {face}
    <div className="what">{children}</div>
    <span className="act">{act}</span>
    <time dateTime={at} title={fullDate(at)}>
      {clock(at)}
    </time>
  </li>
);

/** With whose agreement, and in whose place it was given. */
const Agreed = ({ by, standsFor }: { by: string; standsFor: string | null }) => (
  <>
    {', '}
    {t('with_agreement')} <Decider by={by} standsFor={standsFor} />
  </>
);

export function PastLine({ line }: { line: PastJ }) {
  const { mayManage, seeing } = useCompany();
  const may = useMay();
  const { who, nameOf } = useTeam();
  const { data: models } = useModels();
  const undo = useUndo();
  if (line.kind === 'decision')
    return (
      <li className="dec">
        <Settled ask={line.decision} />
        <time dateTime={line.decision.answeredAt!} title={fullDate(line.decision.answeredAt!)}>
          {clock(line.decision.answeredAt!)}
        </time>
      </li>
    );
  if (line.kind === 'setting') {
    const { setting } = line;
    return (
      <Line face={<Face who={who(setting.actor.id)} size={22} awake />} at={setting.at}>
        <b>{nameOf(setting.actor)}</b> {settingText(setting)}
      </Line>
    );
  }
  if (line.kind === 'sent') {
    const { sent } = line;
    return (
      <Line face={<Face who={who(sent.agent)} size={22} awake />} at={sent.at}>
        <b>{who(sent.agent)?.name ?? t('someone_gone')}</b>
        {sent.agreed && <Agreed by={sent.agreed.id} standsFor={sent.standsFor} />}
        {sent.agreed && ','} <WhatLeft sent={sent} />
      </Line>
    );
  }
  const { change, mark, standsFor } = line;
  const [only] = change.effects;
  const single = change.effects.length === 1 && only?.on === 'record' ? only : undefined;
  const model = single && models?.find((m) => m.id === single.model);
  const able =
    !seeing &&
    change.state === 'applied' &&
    change.effects.length > 0 &&
    change.effects.every((e) => (e.on === 'model' ? mayManage : may.write(e.model)));
  const through = change.via.startsWith('assistant:') ? change.via.slice(10) : null;
  return (
    <Line
      face={<Face who={change.via === 'step' ? AUTO : who(change.actor.id)} size={22} awake />}
      at={mark.at}
      act={
        able && (
          <Button
            kind="gh"
            icon="undo"
            busy={undo.isPending}
            onClick={() => undo.mutate(change.id, { onSuccess: () => tell(t('undone')) })}
          >
            {t('undo_short')}
          </Button>
        )
      }
    >
      <b>{nameOf(change.actor)}</b>
      {change.decidedBy && <Agreed by={change.decidedBy.id} standsFor={standsFor} />}
      {change.decidedBy && ','} <WhatChanged change={change} />
      {change.via === 'form' && ` ${t('by_form')}`}
      {through && ` ${t('through', { name: through })}`}
      {single && <Was effect={single} model={model} />}
      {change.state === 'undone' && change.undoneBy && (
        <span className="was gone">
          <Icon name="undo" size={12} />
          {t('undone_by', { name: nameOf(change.undoneBy) })}
        </span>
      )}
      {(!single || !single.after || !single.before) && change.effects.length > 0 && (
        <details>
          <summary>{t('details')}</summary>
          <Effects effects={change.effects} reason={change.reason} />
        </details>
      )}
    </Line>
  );
}

/** A sentence for each reason something stays, when it has one of its own. */
export const whyKept = (code: string | undefined, name: string | undefined) =>
  code === 'changed_since' && name
    ? t('kept_changed', { name })
    : code === 'record_frozen'
      ? t('kept_frozen')
      : has(`kept_${code}`)
        ? t(`kept_${code}` as 'kept_frozen')
        : t('kept_other');
