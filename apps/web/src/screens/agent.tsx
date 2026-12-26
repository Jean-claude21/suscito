import type { AgentDefinition } from '@kete/work';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { type AgentJ, ApiError, call, useCompany, useDo } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Face, type Who, useTeam } from '../team.tsx';
import { AgentFace } from '../ui/face.tsx';
import { Icon } from '../ui/icons.tsx';
import {
  Button,
  Field,
  FormError,
  IconButton,
  Loading,
  PageHead,
  Problem,
  Seg,
  Sure,
} from '../ui/kit.tsx';
import { tell } from '../ui/toast.tsx';
import { PROGRAMS } from './machines.tsx';
import { RightsList } from './rights.tsx';

export function Agent() {
  const { agent: id } = useParams({ strict: false }) as { agent: string };
  const team = useTeam();
  if (!team.loaded) return <Loading />;
  if (id === 'new') return <Hire look={team.agents.length} />;
  const found = team.agents.find((a) => a.id === id);
  if (!found) return <Problem error={new ApiError('agent_unknown', 404)} />;
  return <Settings key={id} found={found} />;
}

/** Two answers are enough to talk to someone. The rest comes when it is needed. */
function Hire({ look }: { look: number }) {
  const { id: company } = useCompany();
  const go = useNavigate();
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const save = useDo<object, AgentJ>(
    (path, definition) => call('POST', `${path}/agents`, { definition }),
    { then: ['work'], quiet: true },
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      { name, role },
      {
        onSuccess: (a) =>
          void go({ to: '/c/$company/agents/$agent', params: { company, agent: a.id } }),
      },
    );
  };
  return (
    <>
      <PageHead title={t('new_agent')} />
      <div className="sc">
        <div className="col">
          <AgentFace look={look} size={72} mood="work" />
          <h2>{t('two_answers')}</h2>
          <form className="solo" onSubmit={submit}>
            <Field label={t('its_name')}>
              <input
                className="inp"
                required
                maxLength={60}
                autoFocus
                placeholder="Lina"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={t('what_it_does')}>
              <input
                className="inp"
                required
                maxLength={200}
                placeholder={t('what_it_does_ex')}
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </Field>
            <FormError error={save.error} />
            <Button type="submit" kind="pri" busy={save.isPending}>
              {t('create')}
            </Button>
          </form>
          <p className="tx">{t('two_answers_tip')}</p>
        </div>
      </div>
    </>
  );
}

/** On which of the person's machines it thinks, and with which subscription. */
function Thinks({
  value,
  onChange,
}: {
  value: AgentDefinition['thinks'];
  onChange(value: AgentDefinition['thinks']): void;
}) {
  const { me } = useCompany();
  const { place, program } = value ?? {};
  const at = me.machines.find((m) => m.id === place);
  const programs = [...new Set((place ? (at ? [at] : []) : me.machines).flatMap((m) => m.agents))];
  if (program && !programs.includes(program)) programs.push(program);
  return (
    <section>
      <h2>{t('where_it_thinks')}</h2>
      <div className="two">
        <Field label={t('machine')}>
          <select
            className="inp"
            value={place ?? ''}
            onChange={(e) => onChange(e.target.value ? { place: e.target.value } : {})}
          >
            <option value="">{t('any_machine')}</option>
            {me.machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            {place && !at && <option value={place}>{t('machine_removed')}</option>}
          </select>
        </Field>
        <Field label={t('subscription')}>
          <select
            className="inp"
            value={program ?? ''}
            onChange={(e) =>
              onChange({
                ...(place && { place }),
                ...(e.target.value && { program: e.target.value }),
              })
            }
          >
            <option value="">{t('any_subscription')}</option>
            {programs.map((id) => (
              <option key={id} value={id}>
                {PROGRAMS[id]?.name ?? id}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {place && !at && <p className="warn">{t('machine_removed_tip')}</p>}
    </section>
  );
}

function Settings({ found }: { found: Who & { kind: 'agent' } }) {
  const { id: company, me, mayManage, mayWork } = useCompany();
  const team = useTeam();
  const go = useNavigate();
  const [d, setD] = useState<AgentDefinition>(found.agent.definition);
  const [removing, remove] = useState(false);
  const held = team.work!.attributions.filter((a) => a.definition.holder.id === found.id);
  const owner = team.who(found.agent.owner);
  const set = (patch: Partial<AgentDefinition>) => setD({ ...d, ...patch });
  const skill = (i: number, patch: Partial<AgentDefinition['skills'][number]>) =>
    set({ skills: d.skills.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const save = useDo<AgentDefinition>(
    (path, definition) => call('POST', `${path}/agents`, { id: found.id, definition }),
    { then: ['work'], quiet: true },
  );
  const gone = useDo<void>((path) => call('DELETE', `${path}/agents/${found.id}`), {
    then: ['work'],
  });
  const changed = JSON.stringify(d) !== JSON.stringify(found.agent.definition);
  return (
    <>
      <PageHead title={found.name}>
        {mayWork && (
          <Link className="btn" to="/c/$company/talks/$talk" params={{ company, talk: 'new' }}>
            <Icon name="chat" size={15} />
            <span>{t('talk_to_it')}</span>
          </Link>
        )}
        {mayManage && <IconButton icon="trash" name={t('delete')} onClick={() => remove(true)} />}
      </PageHead>
      <div className="sc">
        <form
          className="col w fm2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(d, { onSuccess: () => tell(t('saved')) });
          }}
        >
          <fieldset disabled={!mayManage} className="plain">
            <div className="own">
              <Face who={found} size={56} />
              <div className="two">
                <Field label={t('its_name')}>
                  <input
                    className="inp"
                    required
                    maxLength={60}
                    value={d.name}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </Field>
                <Field label={t('what_it_does')}>
                  <input
                    className="inp"
                    maxLength={200}
                    value={d.role}
                    onChange={(e) => set({ role: e.target.value })}
                  />
                </Field>
              </div>
            </div>
            <section>
              <h2>{t('its_rights')}</h2>
              <p className="tx">{t('its_rights_tip')}</p>
              <RightsList value={d.rights} onChange={(rights) => set({ rights })} />
              <div className="rg">
                <Icon name="table" />
                <span>
                  <b>{t('the_base')}</b>
                  <i>{t(`level_${d.access.level}_tip`)}</i>
                </span>
                <Seg
                  small
                  name={t('the_base')}
                  value={d.access.level}
                  onChange={(level) => set({ access: { ...d.access, level } })}
                  options={[
                    ['write', t('level_write')],
                    ['propose', t('level_propose')],
                    ['read', t('level_read')],
                  ]}
                />
              </div>
            </section>
            <section>
              <h2>{t('its_attributions')}</h2>
              {held.map((a) => (
                <Link
                  key={a.id}
                  className="lk go"
                  to="/c/$company/diagram/$attribution"
                  params={{ company, attribution: a.id }}
                >
                  <span>
                    <b>{a.definition.name}</b>
                    <i>{t('gives', { what: team.factName(a.definition.result.fact) })}</i>
                  </span>
                  <Icon name="right" size={14} />
                </Link>
              ))}
              {!held.length && <p className="tx">{t('no_attribution')}</p>}
            </section>
            <section>
              <Field label={t('how_it_works')} help={t('how_it_works_tip')}>
                <textarea
                  className="inp"
                  rows={5}
                  maxLength={20_000}
                  value={d.instructions}
                  onChange={(e) => set({ instructions: e.target.value })}
                />
              </Field>
            </section>
            <section>
              <h2>{t('skills')}</h2>
              <p className="tx">{t('skills_tip')}</p>
              {d.skills.map((s, i) => (
                <div key={i} className="skill">
                  <Field label={t('skill_name')}>
                    <input
                      className="inp"
                      required
                      maxLength={60}
                      value={s.name}
                      onChange={(e) => skill(i, { name: e.target.value })}
                    />
                  </Field>
                  <Field label={t('skill_text')}>
                    <textarea
                      className="inp"
                      rows={5}
                      maxLength={20_000}
                      value={s.text}
                      onChange={(e) => skill(i, { text: e.target.value })}
                    />
                  </Field>
                  <Button
                    kind="gh"
                    onClick={() => set({ skills: d.skills.filter((_, n) => n !== i) })}
                  >
                    {t('remove')}
                  </Button>
                </div>
              ))}
              {mayManage && (
                <Button
                  icon="plus"
                  onClick={() => set({ skills: [...d.skills, { name: '', text: '' }] })}
                >
                  {t('add_skill')}
                </Button>
              )}
            </section>
            {found.agent.owner === me.id ? (
              <Thinks value={d.thinks} onChange={(thinks) => set({ thinks })} />
            ) : (
              <p className="tx">{t('thinks_with', { name: owner?.name ?? t('someone_gone') })}</p>
            )}
            <FormError error={save.error} />
            {mayManage && (
              <div className="row stick">
                <Button type="submit" kind="pri" busy={save.isPending} disabled={!changed}>
                  {t('save')}
                </Button>
              </div>
            )}
          </fieldset>
        </form>
      </div>
      {removing && (
        <Sure
          title={t('delete_agent', { name: found.name })}
          text={t('delete_agent_tip')}
          action={t('delete')}
          onClose={() => remove(false)}
          onYes={() =>
            gone.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/today', params: { company } }),
            })
          }
        />
      )}
    </>
  );
}
