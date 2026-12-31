// Writing a bet, before it begins: afterwards, one always finds a reason to have been right.
import type { BetDefinition, Count, Reading } from '@kete/goals';
import { Button, errorText, Field, FormError, Loading, longDay, PageHead, tell } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { call, useCompany, useModels } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import { BackToBets } from './bet.tsx';
import { type BetJ, useBets, useReviews } from './bets-data.ts';
import { CountFields, counts, signOf } from './count-fields.tsx';
import { type GoalJ, useGoalDo, useGoals, whole } from './data.ts';
import { asCases } from './figures.tsx';
import { clean } from './form.tsx';
import { asNumber, asText } from './numbers.ts';

export interface BetSearch {
  goal?: string;
  /** The bet it takes up again. */
  after?: string;
  /** What was seen outside and led to it. */
  sign?: string;
}

/** What was before, over as many days, once one has stopped writing. */
function useBefore(count: Count | null, review: string, today: string) {
  const { id, path } = useCompany();
  const now = JSON.stringify({ count, review });
  const [asked, ask] = useState(now);
  useEffect(() => {
    const wait = setTimeout(() => ask(now), 250);
    return () => clearTimeout(wait);
  }, [now]);
  // What was asked, not what is being written: half of it says nothing.
  const its = JSON.parse(asked) as { count: Count | null; review: string };
  return useQuery({
    queryKey: [id, 'goals', 'bets', 'try', asked],
    queryFn: () => call<{ before: Reading | null }>('POST', `${path}/bets/try`, JSON.parse(asked)),
    enabled: !!its.count && counts(its.count) && its.review > today,
    placeholderData: keepPreviousData,
  });
}

/** Waits for what it starts from: a goal, another bet, something seen outside. */
export function NewBetPage() {
  const { goal, after, sign } = useSearch({ strict: false }) as BetSearch;
  const { loaded } = useTeam();
  const goals = useGoals().data;
  const bets = useBets().data;
  const signs = useReviews();
  if (!loaded || !goals || !bets || (sign && signs.isPending)) return <Loading />;
  const old = bets.bets.find((b) => b.id === after);
  const seen = signs.data?.signs.find((s) => s.id === sign);
  return (
    <BetForm
      key={`${goal}${after}${sign}`}
      again={old}
      sign={seen && { id: seen.id, text: seen.text }}
      goal={old?.goal ?? seen?.goal ?? goal}
    />
  );
}

export function BetForm({
  was,
  again,
  sign,
  goal: chosen,
}: {
  /** One that waits, corrected. */
  was?: BetJ;
  again?: BetJ | undefined;
  sign?: { id: string; text: string } | undefined;
  goal?: string | undefined;
}) {
  const { id: company, me } = useCompany();
  const { agents, people } = useTeam();
  const { data: models = [] } = useModels();
  const goals = (useGoals().data?.goals ?? []).filter((g) => !g.paused);
  const bets = useBets().data;
  const today = bets?.today ?? new Date().toLocaleDateString('sv');
  const go = useNavigate();
  const d = (was ?? again)?.definition as BetDefinition | undefined;
  const [goalId, setGoal] = useState(
    was?.goal ?? chosen ?? (goals.length === 1 ? goals[0]!.id : ''),
  );
  const goal = goals.find((g) => g.id === goalId);
  const [text, setText] = useState(d?.text ?? '');
  const [act, setAct] = useState(d?.act ?? '');
  const [who, setWho] = useState(d ? `${d.who.kind}:${d.who.id}` : `person:${me.id}`);
  const [what, setWhat] = useState(d?.what ?? '');
  /** Undefined: as the goal itself is counted. */
  const [picked, setCount] = useState<Count | null | undefined>(d ? d.count : undefined);
  const count = picked === undefined ? ((goal?.definition.count as Count | null) ?? null) : picked;
  const [side, setSide] = useState(d?.side);
  const [need, setNeed] = useState(asText(d?.need));
  const [unit, setUnit] = useState(d?.unit ?? '');
  const [review, setReview] = useState(was?.definition.review ?? '');
  const [did, setDid] = useState(d?.did?.text ?? '');
  const [times, setTimes] = useState(asText(d?.did?.target));
  const [value, setValue] = useState(asText(was ? d?.from?.value : again?.closed?.since.value));
  const [cases, setCases] = useState(asText(was ? d?.from?.cases : again?.closed?.since.cases));
  const [tried, setTried] = useState(false);
  const wrong = useRef<HTMLDivElement>(null);
  const measured = clean(count);
  const before = useBefore(measured, review, today);
  const sideNow = side ?? goal?.definition.side ?? 'least';
  const share = count?.of === 'share';
  const sign1 = count && signOf(count, models);
  const unitNow = share ? '%' : unit || sign1 || '';
  const decides = goal?.may.write ?? false;
  const start = measured ? (before.data?.before ?? null) : null;
  const save = useGoalDo<void, { id: string; begun: boolean }>((path) => {
    const [kind, id] = who.split(':');
    return call('POST', `${path}/bets`, {
      ...(was && { id: was.id }),
      goal: goalId,
      ...(again && { follows: again.id }),
      ...(sign && { sign: sign.id }),
      definition: {
        text,
        act,
        who: { kind, id },
        what,
        side: sideNow,
        need: asNumber(need),
        unit: unitNow,
        count: measured,
        from: measured ? null : { value: asNumber(value), cases: asCases(cases) },
        did: did.trim() ? { text: did, target: asCases(times) } : null,
        review,
      },
    });
  });
  const wanted = asNumber(need);
  const from = measured ? start?.value : asNumber(value);
  const lost = [
    !goal && t('bet_lacks_goal'),
    !text.trim() && t('bet_lacks_text'),
    !act.trim() && t('bet_lacks_act'),
    !what.trim() && t('bet_lacks_what'),
    measured && !counts(measured) && t('goal_lacks_count'),
    wanted === null && t('bet_lacks_need'),
    share && wanted !== null && (wanted < 0 || wanted > 100) && t('error_goal_share'),
    !(review > today) && t('bet_lacks_day'),
    !measured && (asNumber(value) === null || asCases(cases) === null) && t('bet_lacks_from'),
    did.trim() && !asCases(times) && t('bet_lacks_times'),
    wanted !== null &&
      from != null &&
      (sideNow === 'least' ? from >= wanted : from <= wanted) &&
      t('bet_already', { n: whole(from, unitNow) }),
  ].filter((x): x is string => !!x);
  // Said once one has tried, then followed: what is put right leaves the list.
  const missing = tried ? lost : [];
  const submit = () => {
    setTried(true);
    if (lost.length) setTimeout(() => wrong.current?.scrollIntoView({ block: 'center' }));
    else
      save.mutate(undefined, {
        onSuccess: ({ id, begun }) => {
          tell(t(begun ? 'bet_begun' : 'bet_sent'));
          void go({
            to: '/c/$company/objectives/bets/$bet',
            params: { company, bet: id },
            replace: true,
          });
        },
      });
  };
  return (
    <>
      <PageHead
        title={t(was ? 'change_bet' : 'new_bet')}
        back={<BackToBets goal={was ? undefined : chosen} />}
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
            {sign && <p className="note">{t('bet_from_sign', { text: sign.text })}</p>}
            <Field label={t('bet_goal')}>
              <select
                className="inp"
                disabled={!!was}
                value={goalId}
                onChange={(e) => setGoal(e.target.value)}
              >
                {!goal && <option value="">{t('bet_choose_goal')}</option>}
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.definition.text}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('bet_text')}>
              <textarea
                className="inp"
                rows={2}
                maxLength={300}
                placeholder={t('bet_text_ex')}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </Field>
            <Field label={t('bet_do')}>
              <textarea
                className="inp"
                rows={2}
                maxLength={1000}
                placeholder={t('bet_do_ex')}
                value={act}
                onChange={(e) => setAct(e.target.value)}
              />
            </Field>
            <Field label={t('bet_who')}>
              <select className="inp" value={who} onChange={(e) => setWho(e.target.value)}>
                <optgroup label={t('people')}>
                  {people
                    .filter((p) => p.member.role !== 'reader')
                    .map((p) => (
                      <option key={p.id} value={`person:${p.id}`}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label={t('agents')}>
                  {agents.map((a) => (
                    <option key={a.id} value={`agent:${a.id}`}>
                      {a.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </Field>
            <div className="two">
              <Field label={t('bet_did')} help={t('bet_did_tip')}>
                <input
                  className="inp"
                  maxLength={300}
                  placeholder={t('bet_did_ex')}
                  value={did}
                  onChange={(e) => setDid(e.target.value)}
                />
              </Field>
              {did.trim() && (
                <Field label={t('bet_did_times')}>
                  <input
                    className="inp"
                    inputMode="numeric"
                    value={times}
                    onChange={(e) => setTimes(e.target.value)}
                  />
                </Field>
              )}
            </div>
            <h2>{t('bet_how_known')}</h2>
            <Field label={t('bet_what')}>
              <input
                className="inp"
                maxLength={300}
                placeholder={t('bet_what_ex')}
                value={what}
                onChange={(e) => setWhat(e.target.value)}
              />
            </Field>
            <CountFields count={count} start={longDay(today)} onChange={setCount} />
            {!count && (
              <div className="two">
                <Field label={t('bet_now_value')} help={t('bet_now_tip')}>
                  <input
                    className="inp"
                    inputMode="decimal"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                </Field>
                <Field label={t('bet_how_many')} help={t('bet_how_many_tip')}>
                  <input
                    className="inp"
                    inputMode="numeric"
                    value={cases}
                    onChange={(e) => setCases(e.target.value)}
                  />
                </Field>
              </div>
            )}
            <div className="gl-3">
              <div className="fd" role="group" aria-label={t('bet_need')}>
                <span>{t('bet_need')}</span>
                <span className="gl-to">
                  <select
                    className="inp"
                    aria-label={t('goal_side')}
                    value={sideNow}
                    onChange={(e) => setSide(e.target.value as typeof sideNow)}
                  >
                    <option value="least">{t('goal_least')}</option>
                    <option value="most">{t('goal_most')}</option>
                  </select>
                  <input
                    className="inp"
                    inputMode="decimal"
                    aria-label={t('bet_need')}
                    value={need}
                    onChange={(e) => setNeed(e.target.value)}
                  />
                </span>
              </div>
              <Field label={t('goal_unit')}>
                <input
                  className="inp"
                  maxLength={40}
                  disabled={share}
                  placeholder={sign1 || t('goal_unit_ex')}
                  value={share ? '%' : unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
              </Field>
              <Field label={t('bet_review')} help={t('bet_review_tip')}>
                <input
                  className="inp"
                  type="date"
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                />
              </Field>
            </div>
            {missing.length > 0 && (
              <div className="gl-err" role="alert" ref={wrong}>
                {missing.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </div>
            )}
            <FormError error={save.error} />
            <div className="row">
              <Button type="submit" kind="pri" busy={save.isPending}>
                {t(decides || !goal ? 'bet_begin' : 'bet_propose')}
              </Button>
              <Button onClick={() => history.back()}>{t('cancel')}</Button>
            </div>
          </div>
          <aside className="gl-pre" aria-live="polite">
            <h3>{t('bet_start')}</h3>
            {!measured ? (
              <p>{t('bet_start_hand')}</p>
            ) : before.error ? (
              <p>{errorText(before.error)}</p>
            ) : !(review > today) ? (
              <p>{t('bet_start_day')}</p>
            ) : start ? (
              <>
                <p>
                  {start.value === null ? (
                    t('goal_no_figure')
                  ) : (
                    <>
                      <b className="num">{whole(start.value, unitNow)}</b>{' '}
                      {t('bet_cases', { n: start.cases })}
                    </>
                  )}
                </p>
                <p className="tx">{t(measured.since ? 'bet_start_same' : 'bet_start_now')}</p>
              </>
            ) : null}
            <h3>{t('bet_why_before')}</h3>
            <p className="tx">{t('bet_why_before_tip')}</p>
            {goal?.definition.guard && (
              <>
                <h3>{t('goal_guard')}</h3>
                <p>{goal.definition.guard.text}</p>
              </>
            )}
            <Learned goal={goal} bets={bets?.bets ?? []} />
          </aside>
        </form>
      </div>
    </>
  );
}

/** What was learned near this goal: read before trying again. */
function Learned({ goal, bets }: { goal: GoalJ | undefined; bets: BetJ[] }) {
  const { id: company } = useCompany();
  const near = bets.filter(
    (b) => b.closed && goal && (b.goal === goal.id || b.place.id === goal.place.id),
  );
  if (!near.length) return null;
  return (
    <>
      <h3>{t('bet_known')}</h3>
      <ul>
        {near.slice(0, 5).map((b) => (
          <li key={b.id}>
            <Link
              className="lnk"
              to="/c/$company/objectives/bets/$bet"
              params={{ company, bet: b.id }}
            >
              {b.closed!.lesson}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
