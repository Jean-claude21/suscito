import {
  Button,
  Field,
  FormError,
  Icon,
  IconButton,
  Loading,
  PageHead,
  Problem,
  Seg,
  Sure,
  tell,
} from '@kete/ui';
import type { Attribution as Definition, Right } from '@kete/work';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import {
  ApiError,
  type AttributionJ,
  call,
  useCompany,
  useDo,
  useModels,
} from '../../shared/api.ts';
import { nodesOf } from './canvas.tsx';
import { finished, isReady, newStart, StartEditor, startIcon, useWakes } from './start.tsx';
import { TryOut } from './try-out.tsx';
import { takers } from './layout.ts';
import { t } from '../../i18n/index.ts';
import { Face, type Team, useTeam } from '../../shared/team.tsx';
import { type Draft, FieldsEditor, fromDrafts, newDraft, slug, toDrafts } from '../base/index.ts';
import { RightsList } from '../agents/index.ts';

export function Attribution() {
  const { attribution: id } = useParams({ strict: false }) as { attribution: string };
  const team = useTeam();
  if (!team.loaded) return <Loading />;
  const found = team.work!.attributions.find((a) => a.id === id);
  if (id !== 'new' && !found) return <Problem error={new ApiError('attribution_unknown', 404)} />;
  return <Form key={id} team={team} found={found} />;
}

/** A team, and a role in it when there is one. */
const placeKey = (team: string | null, role?: string | null) =>
  !team ? '' : role ? `${team} ${role}` : team;

function Form({ team, found }: { team: Team; found: AttributionJ | undefined }) {
  const { id: company, mayManage, mayWork } = useCompany();
  const go = useNavigate();
  const d = found?.definition;
  const [name, setName] = useState(d?.name ?? '');
  const [purpose, setPurpose] = useState(d?.purpose ?? '');
  const asked = useSearch({ strict: false }) as {
    team?: string;
    role?: string;
    who?: string;
    wakes?: string;
  };
  const [wakes, setWakes] = useState(d?.wake.facts ?? (asked.wakes ? [asked.wakes] : []));
  const [start, setStart] = useState(d?.wake.start);
  const [mode, setMode] = useState<'any' | 'all'>(d?.wake.mode ?? 'any');
  // Given from the page of a team: its place is chosen already.
  const [holder, setHolder] = useState(d?.holder.id ?? asked.who ?? '');
  const [place, setPlace] = useState(() =>
    found ? placeKey(found.team, found.role) : asked.team ? placeKey(asked.team, asked.role) : null,
  );
  const [title, setTitle] = useState(d ? team.factName(d.result.fact) : '');
  const [review, setReview] = useState(d?.result.review ?? false);
  const [rights, setRights] = useState<Record<string, Right>>(d?.rights ?? {});
  const [enabled, setEnabled] = useState(found?.enabled ?? true);
  const [fields, setFields] = useState<Draft[]>(() =>
    d
      ? toDrafts(d.result.fields)
      : [{ ...newDraft(), label: t('default_field'), required: true, long: true } as Draft],
  );
  const [removing, remove] = useState(false);
  const [trying, tryIt] = useState(false);

  const { data: models = [] } = useModels();
  const wakesOf = useWakes(team.factName);
  const woken = (wakes.length > 0 || !!start) && (!start || isReady(start));
  const list = team.work!.attributions;
  const others = list.filter((a) => a.id !== found?.id);
  const facts = [...team.outsideFacts, ...others.map((a) => a.definition.result.fact)];
  const w = team.who(holder);
  /** Where this can belong: the teams of whoever takes it, and the roles they hold there. */
  const places = team
    .placesOf(holder)
    .flatMap(({ team: g }) => [
      ...g.definition.roles
        .filter((r) => r.who === holder)
        .map((r) => ({ key: placeKey(g.id, r.id), name: `${r.name}, ${g.definition.name}` })),
      { key: placeKey(g.id, null), name: g.definition.name },
    ]);
  const kept = places.some((p) => p.key === place) || place === '' ? place : null;
  const at = kept ?? places[0]?.key ?? '';
  const next = found ? takers(nodesOf(others), found.definition.result.fact) : [];

  const save = useDo<object, AttributionJ>(
    (path, input) => call('POST', `${path}/attributions`, input),
    { then: ['work'], quiet: true },
  );
  const gone = useDo<void>((path) => call('DELETE', `${path}/attributions/${found!.id}`), {
    then: ['work'],
  });
  const now = useDo<void, { case: string }>(
    (path) => call('POST', `${path}/attributions/${found!.id}/start`),
    { then: ['cases'] },
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!w || !woken || !fields.some((f) => f.label.trim())) return;
    // The short name never changes: what already happened bears it.
    const fact = d?.result.fact ?? slug(title, [...facts, 'message'], 'result');
    const definition: Definition = {
      name,
      purpose,
      holder: { kind: w.kind, id: w.id },
      wake: { facts: wakes, mode, ...(start ? { start: finished(start) } : {}) },
      result: {
        fact,
        title,
        fields: fromDrafts(fields) as Definition['result']['fields'],
        review: w.kind === 'agent' && review,
      },
      rights: w.kind === 'agent' ? rights : {},
    };
    save.mutate(
      {
        ...(found ? { id: found.id } : {}),
        enabled,
        definition,
        team: at.split(' ')[0] || null,
        role: at.split(' ')[1] ?? null,
      },
      {
        onSuccess: (made) => {
          tell(t('saved'));
          // Not in service yet: the next step is to try it.
          if (!found && !enabled)
            void go({
              to: '/c/$company/diagram/$attribution',
              params: { company, attribution: made.id },
            });
          else void go({ to: '/c/$company/diagram', params: { company }, search: { view: 'how' } });
        },
      },
    );
  };
  const ready =
    name.trim() &&
    purpose.trim() &&
    title.trim() &&
    w &&
    woken &&
    fields.some((f) => f.label.trim());
  const free = facts.filter((f) => !wakes.includes(f));

  return (
    <>
      <PageHead
        title={found ? d!.name : t('new_attribution')}
        back={
          <Link
            className="ib"
            to="/c/$company/diagram"
            params={{ company }}
            aria-label={t('back_diagram')}
            title={t('back_diagram')}
          >
            <Icon name="left" />
          </Link>
        }
      >
        {found?.enabled && d!.wake.start?.on === 'time' && mayWork && (
          <Button
            icon="right"
            busy={now.isPending}
            onClick={() =>
              now.mutate(undefined, {
                onSuccess: (made) =>
                  void go({
                    to: '/c/$company/cases/$case',
                    params: { company, case: made.case },
                  }),
              })
            }
          >
            {t('start_now')}
          </Button>
        )}
        {found && mayManage && (
          <Button icon="eye" onClick={() => tryIt(true)}>
            {t('try_out')}
          </Button>
        )}
        {found && mayManage && (
          <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />
        )}
      </PageHead>
      <div className="sc">
        <div className="nw">
          <form className="fm" onSubmit={submit}>
            <fieldset disabled={!mayManage} className="plain">
              <div className="q">
                <Field label={t('what_must_be_done')}>
                  <input
                    className="inp"
                    required
                    maxLength={80}
                    value={name}
                    placeholder={t('what_must_be_done_ex')}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
              </div>
              <div className="q">
                <Field label={t('when_well_done')} help={t('when_well_done_tip')}>
                  <textarea
                    className="inp"
                    required
                    rows={4}
                    maxLength={4000}
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                  />
                </Field>
              </div>
              <div className="q">
                <h2>{t('what_wakes_it')}</h2>
                {start && (
                  <StartEditor
                    start={start}
                    onChange={setStart}
                    onRemove={() => setStart(undefined)}
                  />
                )}
                {wakes.map((f) => {
                  const from = others.find((a) => a.definition.result.fact === f);
                  const lost = !from && !team.outsideFacts.includes(f);
                  return (
                    <div key={f} className="lk">
                      <span className="xt">
                        <Icon name={f === 'message' ? 'mail' : 'arrow'} size={13} />
                      </span>
                      <span>
                        <b>{team.factName(f)}</b>
                        <i className={lost ? 'warn' : ''}>
                          {from
                            ? `${team.who(from.definition.holder.id)?.name ?? ''}, ${from.definition.name}`
                            : lost
                              ? t('nobody_gives')
                              : t('from_outside')}
                        </i>
                      </span>
                      <IconButton
                        small
                        icon="x"
                        name={t('remove_wake', { name: team.factName(f) })}
                        onClick={() => setWakes(wakes.filter((x) => x !== f))}
                      />
                    </div>
                  );
                })}
                {(free.length > 0 || !start) && wakes.length < 8 && (
                  <select
                    className="inp"
                    aria-label={t('add_wake')}
                    value=""
                    required={!wakes.length && !start}
                    onChange={(e) => {
                      const chosen = e.target.value;
                      if (chosen === ':record') setStart(newStart.record(models));
                      else if (chosen === ':time') setStart(newStart.time());
                      else if (chosen) setWakes([...wakes, chosen]);
                    }}
                  >
                    <option value="">{t(wakes.length || start ? 'add_wake' : 'choose')}</option>
                    {!start && models.length > 0 && (
                      <option value=":record">{t('when_record')}</option>
                    )}
                    {!start && <option value=":time">{t('when_time')}</option>}
                    {free.map((f) => (
                      <option key={f} value={f}>
                        {team.factName(f)}
                      </option>
                    ))}
                  </select>
                )}
                {wakes.length > 1 && (
                  <Seg
                    name={t('when_to_start')}
                    value={mode}
                    onChange={setMode}
                    options={[
                      ['any', t('wake_any')],
                      ['all', t('wake_all')],
                    ]}
                  />
                )}
              </div>
              <div className="q">
                <h2>{t('who_takes_it')}</h2>
                <div className="wh" role="group" aria-label={t('who_takes_it')}>
                  {team.all
                    .filter((x) => x.kind === 'agent' || x.member.role !== 'reader')
                    .map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        className={x.id === holder ? 'on' : ''}
                        aria-pressed={x.id === holder}
                        onClick={() => setHolder(x.id)}
                      >
                        <Face who={x} size={30} awake={x.id === holder} />
                        <span>{x.name}</span>
                      </button>
                    ))}
                </div>
                {!team.agents.length && (
                  <Link
                    className="lnk"
                    to="/c/$company/agents/$agent"
                    params={{ company, agent: 'new' }}
                  >
                    {t('new_agent')}
                  </Link>
                )}
                {places.length > 0 && (
                  <Field label={t('for_which_role')} help={t('for_which_role_tip')}>
                    <select className="inp" value={at} onChange={(e) => setPlace(e.target.value)}>
                      {places.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.name}
                        </option>
                      ))}
                      <option value="">{t('for_no_team')}</option>
                    </select>
                  </Field>
                )}
              </div>
              <div className="q">
                <Field label={t('what_it_gives')} help={t('what_it_gives_tip')}>
                  <input
                    className="inp"
                    required
                    maxLength={60}
                    value={title}
                    placeholder={t('what_it_gives_ex')}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>
              </div>
              <div className="q">
                <h2>{t('what_to_fill')}</h2>
                <FieldsEditor drafts={fields} onChange={setFields} without={['file', 'who']} />
              </div>
              {w?.kind === 'agent' && (
                <div className="q">
                  <h2>{t('its_rights_here')}</h2>
                  <RightsList
                    inherited={w.agent.definition.rights}
                    value={rights}
                    onChange={setRights}
                  />
                  <label className="yes">
                    <input
                      type="checkbox"
                      checked={review}
                      onChange={(e) => setReview(e.target.checked)}
                    />
                    {t('review_result')}
                  </label>
                </div>
              )}
              <label className="yes">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                />
                <span>
                  {t('is_on')}
                  {!enabled && <i className="tx">{t('is_on_tip')}</i>}
                </span>
              </label>
              <FormError error={save.error} />
              {mayManage && (
                <div className="row">
                  <Button type="submit" kind="pri" busy={save.isPending} disabled={!ready}>
                    {t(found ? 'save' : 'add_to_diagram')}
                  </Button>
                  {found && <p className="tx">{t('next_cases_only')}</p>}
                </div>
              )}
            </fieldset>
          </form>
          <aside className="pvw">
            <h2>{t('its_place')}</h2>
            <div className={`pv ${woken ? '' : 'gh'}`}>
              <span className="xt">
                <Icon
                  name={start ? startIcon(start) : wakes[0] === 'message' ? 'mail' : 'arrow'}
                  size={14}
                />
              </span>
              <span>
                <b>
                  {woken
                    ? wakesOf({
                        facts: wakes,
                        mode,
                        ...(start ? { start: finished(start) } : {}),
                      }).join(', ')
                    : t('its_wake')}
                </b>
                <i>{t(woken ? 'wakes_it' : 'to_choose')}</i>
              </span>
            </div>
            <span className="vv" />
            <div className="pv mid">
              {w ? <Face who={w} size={34} awake /> : <span className="xt">?</span>}
              <span>
                <b>{name || t('your_attribution')}</b>
                <i>{title ? t('gives', { what: title }) : t('result_to_write')}</i>
              </span>
            </div>
            <span className="vv" />
            {next.length ? (
              next.map((n) => {
                const a = others.find((x) => x.id === n.id)!.definition;
                return (
                  <div key={n.id} className="pv">
                    <Face who={team.who(a.holder.id)} size={26} />
                    <span>
                      <b>{a.name}</b>
                      <i>{team.who(a.holder.id)?.name}</i>
                    </span>
                  </div>
                );
              })
            ) : (
              <div className="pv gh">
                <span className="xt">
                  <Icon name="flag" size={14} />
                </span>
                <span>
                  <b>{t('path_ends')}</b>
                  <i>{t('path_ends_tip')}</i>
                </span>
              </div>
            )}
          </aside>
        </div>
      </div>
      {trying && <TryOut of={found!} onClose={() => tryIt(false)} />}
      {removing && (
        <Sure
          title={t('delete_attribution')}
          text={t('delete_attribution_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () =>
                void go({
                  to: '/c/$company/diagram',
                  params: { company },
                  search: { view: 'how' },
                }),
            })
          }
        />
      )}
    </>
  );
}
