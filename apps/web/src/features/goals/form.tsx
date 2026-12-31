// Writing a goal, or writing it again, with what it counts beside it.
import type { Count, GoalDefinition } from '@kete/goals';
import { Button, Dialog, Field, FormError, Icon, longDay, PageHead, tell } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { ApiError, call, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { complete } from '../base/index.ts';
import { Choices } from './answers.tsx';
import { CountFields, counts, signOf } from './count-fields.tsx';
import { type GoalJ, MOST, stateOf, useGoalDo, useGoals } from './data.ts';
import { Back } from './kit.tsx';
import { useMyPlaces } from './list.tsx';
import { asNumber, asText } from './numbers.ts';
import { Preview, useTrial } from './preview.tsx';

/** What a sentence, or what a team wrote before, already says of it. */
export type Begun = Partial<
  Pick<GoalDefinition, 'text' | 'kind' | 'side' | 'unit' | 'count'> & {
    target: number | null;
    by: string | null;
    from: number;
    lever: string;
    guard: string;
  }
>;
interface Beside {
  text: string;
  count: Count | null;
  bound: string;
  unit: string;
  side: 'least' | 'most';
}
const beside = (
  of: { text: string; count: Count | null; bound: number | null; unit: string } | null | undefined,
  side: Beside['side'],
): Beside => ({
  text: of?.text ?? '',
  count: of?.count ?? null,
  bound: asText(of?.bound),
  unit: of?.unit ?? '',
  side,
});
/** A condition half written asks nothing. */
export const clean = (c: Count | null): Count | null =>
  c && { ...c, where: c.where.filter(complete), good: c.good.filter(complete) };

export function GoalForm({
  was,
  begun = {},
  place: chosen,
  follows = false,
  onBack,
}: {
  was?: GoalJ;
  begun?: Begun;
  /** `team:<id>` or `project:<id>`. */
  place?: string | undefined;
  /** It takes the place of the sentence of the team. */
  follows?: boolean;
  onBack?(): void;
}) {
  const { id: company, me } = useCompany();
  const { people } = useTeam();
  const { data } = useGoals();
  const { data: models = [] } = useModels();
  const places = useMyPlaces();
  const go = useNavigate();
  const today = data?.today ?? new Date().toLocaleDateString('sv');
  const d = was?.definition as GoalDefinition | undefined;
  const first = places.find((p) => `${p.kind}:${p.id}` === chosen) ?? places[0];
  const [place, setPlace] = useState(
    was ? `${was.place.kind}:${was.place.id}` : first ? `${first.kind}:${first.id}` : '',
  );
  const answers = people.filter((p) => p.member.role !== 'reader');
  const [owner, setOwner] = useState(() => {
    const wanted = d?.owner ?? first?.lead;
    return answers.some((p) => p.id === wanted) ? wanted! : d ? '' : me.id;
  });
  const [text, setText] = useState(d?.text ?? begun.text ?? '');
  const [kind, setKind] = useState(d?.kind ?? begun.kind ?? 'firm');
  const [side, setSide] = useState(d?.side ?? begun.side ?? 'least');
  const [count, setCount] = useState<Count | null>(d?.count ?? begun.count ?? null);
  const [target, setTarget] = useState(asText(d?.target ?? begun.target));
  const [unit, setUnit] = useState(d?.unit ?? begun.unit ?? '');
  const [start, setStart] = useState(d?.start ?? today);
  const [by, setBy] = useState(d?.by ?? begun.by ?? '');
  /** Null: worked out from what is counted. */
  const [from, setFrom] = useState<string | null>(
    d ? asText(d.from) : begun.from === undefined ? null : asText(begun.from),
  );
  const [lever, setLever] = useState(() =>
    beside(
      d ? d.lever : begun.lever ? { text: begun.lever, count: null, bound: null, unit: '' } : null,
      'least',
    ),
  );
  const [guard, setGuard] = useState(() =>
    beside(
      d ? d.guard : begun.guard ? { text: begun.guard, count: null, bound: null, unit: '' } : null,
      d?.guard?.side ?? 'most',
    ),
  );
  const [serves, setServes] = useState(d?.serves ?? '');
  const [tried, setTried] = useState(false);
  const [full, setFull] = useState<string[] | null>(null);
  const wrong = useRef<HTMLDivElement>(null);
  const measured = clean(count);
  const trial = useTrial(measured, start);
  const share = count?.of === 'share';
  // What happens from its first day on begins at nothing; all the rest, where one is.
  const begins =
    count?.since && (count.of === 'count' || count.of === 'sum') ? 0 : (trial.data?.value ?? 0);
  const fromText = from ?? (count ? asText(begins) : '0');
  const sign = count && signOf(count, models);
  const unitNow = share ? '%' : unit || sign || '';
  const save = useGoalDo<string | undefined, { id: string }>(async (path, instead) => {
    const [at, id] = place.split(':');
    const side1 = (b: Beside) =>
      b.text.trim()
        ? {
            text: b.text,
            count: clean(b.count),
            bound: asNumber(b.bound),
            unit: b.count?.of === 'share' ? '%' : b.unit,
          }
        : null;
    const guarded = side1(guard);
    const definition = {
      text,
      kind,
      side,
      from: asNumber(fromText),
      target: asNumber(target),
      unit: unitNow,
      start,
      by,
      owner,
      count: measured,
      lever: side1(lever),
      guard: guarded && { ...guarded, side: guard.side },
      serves: serves || null,
    };
    const saved = await call<{ id: string }>('POST', `${path}/goals`, {
      ...(was && { id: was.id }),
      place: { kind: at, id },
      definition,
      follows,
      ...(instead && { instead }),
    });
    // Written by hand, its first figure is where it begins.
    if (!measured && !was && start <= today)
      await call('PUT', `${path}/goals/${saved.id}/figure`, {
        part: 'goal',
        value: definition.from,
      });
    return saved;
  });
  const put = (instead?: string) =>
    save.mutate(instead, {
      onSuccess: ({ id }) => {
        const name = people.find((p) => p.id === owner)?.name ?? '';
        tell(was ? t('saved') : t('goal_made', { name }));
        void go({
          to: '/c/$company/objectives/$goal',
          params: { company, goal: id },
          replace: !!was,
        });
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'too_many_goals')
          setFull(error.details.goals as string[]);
      },
    });
  const lost = [
    !text.trim() && t('goal_lacks_text'),
    asNumber(target) === null && t('goal_lacks_target'),
    share &&
      !((asNumber(target) ?? 0) >= 0 && (asNumber(target) ?? 0) <= 100) &&
      t('error_goal_share'),
    asNumber(fromText) === null && t('goal_lacks_from'),
    (!by || (by <= today && by !== d?.by) || by <= start) && t('goal_lacks_day'),
    !start && t('goal_lacks_start'),
    !owner && t('goal_lacks_owner'),
    !place && t('goal_lacks_place'),
    measured && !counts(measured) && t('goal_lacks_count'),
    ...[lever, guard].map(
      (b) => b.count && !counts(clean(b.count)!) && t('goal_lacks_count_of', { text: b.text }),
    ),
  ].filter((x, i, all): x is string => !!x && all.indexOf(x) === i);
  // Said once one has tried, then followed: what is put right leaves the list.
  const missing = tried ? lost : [];
  const submit = () => {
    setTried(true);
    if (lost.length) setTimeout(() => wrong.current?.scrollIntoView({ block: 'center' }));
    else put();
  };
  const cancel = onBack ?? (() => void go({ to: '.', search: {} }));
  const again = was && JSON.stringify(was.definition.count) !== JSON.stringify(measured);
  const known = data?.goals.filter((g) => full?.includes(g.id)) ?? [];
  const larger = (data?.goals ?? []).filter((g) => g.id !== was?.id && !g.paused);
  return (
    <>
      <PageHead
        title={t(was ? 'change_goal' : 'new_goal')}
        back={<Back {...(was && { to: was.id })} />}
      />
      <div className="sc">
        <form
          className="gl-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="gl-ed">
            <Field label={t('goal_text')}>
              <textarea
                className="inp"
                rows={2}
                maxLength={300}
                placeholder={t('goal_text_ex')}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            <Choices
              name={t('goal_kind')}
              value={kind}
              onChange={setKind}
              of={[
                ['firm', t('goal_firm'), t('goal_firm_tip')],
                ['bold', t('goal_bold'), t('goal_bold_tip')],
              ]}
            />
            <h2>{t('goal_result')}</h2>
            <CountFields count={count} start={longDay(start || today)} onChange={setCount} />
            {again && <p className="note">{t('goal_new_line')}</p>}
            <div className="gl-3">
              <div className="fd" role="group" aria-label={t('aim_target')}>
                <span>{t('aim_target')}</span>
                <span className="gl-to">
                  <select
                    className="inp"
                    aria-label={t('goal_side')}
                    value={side}
                    onChange={(e) => setSide(e.target.value as typeof side)}
                  >
                    <option value="least">{t('goal_least')}</option>
                    <option value="most">{t('goal_most')}</option>
                  </select>
                  <input
                    className="inp"
                    inputMode="decimal"
                    aria-label={t('aim_target')}
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </span>
              </div>
              <Field label={t('goal_unit')}>
                <input
                  className="inp"
                  maxLength={40}
                  disabled={share}
                  placeholder={sign || t('goal_unit_ex')}
                  value={share ? '%' : unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
              </Field>
              <Field label={t('aim_day')}>
                <input
                  className="inp"
                  type="date"
                  value={by}
                  onChange={(e) => setBy(e.target.value)}
                />
              </Field>
              <Field label={t(count || was ? 'goal_from' : 'aim_now')}>
                <input
                  className="inp"
                  inputMode="decimal"
                  value={fromText}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </Field>
              <Field label={t('goal_start')}>
                <input
                  className="inp"
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </Field>
            </div>
            <h2>{t('goal_around')}</h2>
            <BesideFields
              label={t('goal_lever')}
              help={t('goal_lever_tip')}
              example={t('goal_lever_ex')}
              start={longDay(start || today)}
              of={lever}
              onChange={setLever}
            />
            <BesideFields
              sided
              label={t('goal_guard')}
              help={t('goal_guard_tip')}
              example={t('goal_guard_ex')}
              start={longDay(start || today)}
              of={guard}
              onChange={setGuard}
            />
            <div className="two">
              <Field label={t('goal_place')}>
                <select
                  className="inp"
                  disabled={!!was}
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                >
                  {places.map((p) => (
                    <option key={p.id} value={`${p.kind}:${p.id}`}>
                      {p.kind === 'project' ? t('goal_project', { name: p.name }) : p.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('goal_owner')} help={t('goal_owner_tip')}>
                <select className="inp" value={owner} onChange={(e) => setOwner(e.target.value)}>
                  {!owner && <option value="">{t('goal_choose_owner')}</option>}
                  {answers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
              {larger.length > 0 && (
                <Field label={t('goal_serves')} help={t('goal_serves_tip')}>
                  <select
                    className="inp"
                    value={serves}
                    onChange={(e) => setServes(e.target.value)}
                  >
                    <option value="">{t('goal_serves_none')}</option>
                    {larger.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.definition.text}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            {missing.length > 0 && (
              <div className="gl-err" role="alert" ref={wrong}>
                {missing.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </div>
            )}
            {!full && <FormError error={save.error} />}
            <div className="row">
              <Button type="submit" kind="pri" busy={save.isPending}>
                {t(was ? 'save' : 'goal_create')}
              </Button>
              <Button onClick={cancel}>{t('cancel')}</Button>
            </div>
          </div>
          <Preview count={measured} trial={trial} unit={unitNow} />
        </form>
      </div>
      {full && (
        <Dialog title={t('goals_full')} onClose={() => setFull(null)}>
          <p>{t('goals_full_tip', { n: MOST })}</p>
          <div className="lines gl-me">
            {known.map((g) => (
              <button
                key={g.id}
                type="button"
                className="line"
                aria-label={t('goal_pause_this', { goal: g.definition.text })}
                disabled={save.isPending}
                onClick={() => {
                  setFull(null);
                  put(g.id);
                }}
              >
                <Icon name="pause" />
                <span>
                  <b>{g.definition.text}</b>
                  <i>{stateOf(g).word}</i>
                </span>
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Said in words; followed with a figure when one asks for it. */
function BesideFields({
  label,
  help,
  example,
  start,
  sided,
  of,
  onChange,
}: {
  label: string;
  help: string;
  example: string;
  start: string;
  sided?: boolean;
  of: Beside;
  onChange(next: Beside): void;
}) {
  const [following, follow] = useState(!!of.count || of.bound !== '');
  const set = (next: Partial<Beside>) => onChange({ ...of, ...next });
  return (
    <div className="gl-bs" role="group" aria-label={label}>
      <Field label={label} help={help}>
        <input
          className="inp"
          maxLength={300}
          placeholder={example}
          value={of.text}
          onChange={(e) => set({ text: e.target.value })}
        />
      </Field>
      {of.text.trim() && (
        <label className="gl-ck">
          <input
            type="checkbox"
            checked={following}
            onChange={(e) => {
              follow(e.target.checked);
              if (!e.target.checked) set({ count: null, bound: '', unit: '' });
            }}
          />
          {t(sided ? 'goal_follow_guard' : 'goal_follow_lever')}
        </label>
      )}
      {of.text.trim() && following && (
        <div className="gl-in">
          <CountFields count={of.count} start={start} onChange={(count) => set({ count })} />
          <div className="two">
            <div className="fd" role="group" aria-label={t(sided ? 'goal_limit' : 'aim_target')}>
              <span>{t(sided ? 'goal_limit' : 'aim_target')}</span>
              <span className="gl-to">
                {sided && (
                  <select
                    className="inp"
                    aria-label={t('goal_side')}
                    value={of.side}
                    onChange={(e) => set({ side: e.target.value as Beside['side'] })}
                  >
                    <option value="most">{t('goal_most')}</option>
                    <option value="least">{t('goal_least')}</option>
                  </select>
                )}
                <input
                  className="inp"
                  inputMode="decimal"
                  aria-label={t(sided ? 'goal_limit' : 'aim_target')}
                  value={of.bound}
                  onChange={(e) => set({ bound: e.target.value })}
                />
              </span>
            </div>
            <Field label={t('goal_unit')}>
              <input
                className="inp"
                maxLength={40}
                disabled={of.count?.of === 'share'}
                value={of.count?.of === 'share' ? '%' : of.unit}
                onChange={(e) => set({ unit: e.target.value })}
              />
            </Field>
          </div>
        </div>
      )}
    </div>
  );
}
