import { Field, Icon, IconButton, size } from '@kete/ui';
import { Writing } from '@kete/writing';
import { t } from '../../i18n/index.ts';
import { useCompany } from '../../shared/api.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import type { Holder, SkillDocumentJ } from './api.ts';

export interface Draft {
  name: string;
  about: string;
  text: string;
}
/** What a skill says: its name, when to open it, how to do it. */
export function SkillFields({ value, onChange }: { value: Draft; onChange(next: Draft): void }) {
  const set = (patch: Partial<Draft>) => onChange({ ...value, ...patch });
  return (
    <>
      <Field label={t('skill_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          placeholder={t('skill_name_ex')}
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
        />
      </Field>
      <Field label={t('skill_about')} help={t('skill_about_tip')}>
        <textarea
          className="inp"
          rows={2}
          maxLength={1000}
          placeholder={t('skill_about_ex')}
          value={value.about}
          onChange={(e) => set({ about: e.target.value })}
        />
      </Field>
      <Writing
        label={t('skill_text')}
        help={t('skill_text_tip')}
        required
        rows={12}
        max={50_000}
        value={value.text}
        onChange={(text) => set({ text })}
      />
    </>
  );
}

/** What came with it, before it is kept. A program is said to be one. */
export function Came({
  documents,
  onLeave,
}: {
  documents: SkillDocumentJ[];
  onLeave(id: string): void;
}) {
  if (!documents.length) return null;
  return (
    <div className="fd">
      <span>{t('reference')}</span>
      <ul className="sk-docs">
        {documents.map((d) => (
          <li key={d.id}>
            <Icon name={d.program ? 'code' : 'file'} />
            <span>
              <b>{d.name}</b>
              <i>{d.program ? t('skill_program') : size(d.size ?? 0)}</i>
            </span>
            <IconButton
              small
              icon="x"
              name={t('remove_named', { name: d.name })}
              onClick={() => onLeave(d.id)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Who has it. Only who manages gives it further. */
export function Holders({ value, onChange }: { value: Holder[]; onChange(next: Holder[]): void }) {
  const { mayManage } = useCompany();
  const { agents, teams, who } = useTeam();
  const nameOf = (h: Holder) => {
    if (h === 'everyone') return t('whole_company');
    const [kind, id] = h.split(':');
    return kind === 'agent'
      ? who(id)?.name
      : t('team_named', { name: teams.find((x) => x.id === id)?.definition.name ?? '' });
  };
  const all = value.includes('everyone');
  const left = (h: Holder) => !value.includes(h);
  return (
    <div className="fd">
      <span>{t('skill_given_to')}</span>
      {value.length > 0 && (
        <ul className="sk-who">
          {value.map((h) => {
            const agent = h.startsWith('agent:') ? who(h.slice(6)) : undefined;
            const name = nameOf(h) ?? t('someone_gone');
            return (
              <li key={h}>
                {agent ? (
                  <Face who={agent} size={20} />
                ) : (
                  <Icon name={h === 'everyone' ? 'globe' : 'users'} />
                )}
                <b>{name}</b>
                {mayManage && (
                  <IconButton
                    small
                    icon="x"
                    name={t('take_back_from', { name })}
                    onClick={() => onChange(value.filter((o) => o !== h))}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!value.length && <p className="tx">{t('skill_nobody')}</p>}
      {mayManage && !all && (
        <select
          className="inp sk-give"
          aria-label={t('give_to')}
          value=""
          onChange={(e) => onChange([...value, e.target.value])}
        >
          <option value="">{t('give_to')}</option>
          <option value="everyone">{t('whole_company')}</option>
          {teams.some((x) => left(`team:${x.id}`)) && (
            <optgroup label={t('nav_teams')}>
              {teams
                .filter((x) => left(`team:${x.id}`))
                .map((x) => (
                  <option key={x.id} value={`team:${x.id}`}>
                    {x.definition.name}
                  </option>
                ))}
            </optgroup>
          )}
          {agents.some((x) => left(`agent:${x.id}`)) && (
            <optgroup label={t('agents')}>
              {agents
                .filter((x) => left(`agent:${x.id}`))
                .map((x) => (
                  <option key={x.id} value={`agent:${x.id}`}>
                    {x.name}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
      )}
    </div>
  );
}
