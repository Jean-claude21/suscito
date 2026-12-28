import { Button, Dialog, Field, FormError, Icon, Seg, tell } from '@kete/ui';
import type { AgentDefinition } from '@kete/work';
import { type ReactNode, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { Who } from '../../shared/team.tsx';
import { RightsList } from './rights.tsx';
import { Thinks } from './thinks.tsx';

export type AgentWho = Who & { kind: 'agent' };

/** Something one changes in a window, then keeps. Who may not change it reads it. */
export function Editing({
  title,
  onClose,
  onSave,
  onRemove,
  wide,
  may,
  ready = true,
  action = t('save'),
  children,
}: {
  title: string;
  onClose(): void;
  onSave(): Promise<unknown>;
  onRemove?: (() => Promise<unknown>) | undefined;
  /** Who manages may, when nothing is said. */
  may?: boolean;
  /** Whether it can be kept as it is. */
  ready?: boolean;
  /** What its button says. */
  action?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  const { mayManage } = useCompany();
  const allowed = may ?? mayManage;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = (job: () => Promise<unknown>, said: string) => {
    setBusy(true);
    setError(null);
    job().then(
      () => {
        tell(said);
        onClose();
      },
      (e: unknown) => {
        setError(e);
        setBusy(false);
      },
    );
  };
  return (
    <Dialog title={title} onClose={onClose} wide={!!wide}>
      <form
        className="edit"
        onSubmit={(e) => {
          e.preventDefault();
          run(onSave, t('saved'));
        }}
      >
        <fieldset className="plain" disabled={!allowed}>
          {children}
        </fieldset>
        <FormError error={error} />
        {allowed && (
          <div className="row">
            <Button type="submit" kind="pri" busy={busy} disabled={!ready}>
              {action}
            </Button>
            <Button onClick={onClose}>{t('cancel')}</Button>
            {onRemove && (
              <Button
                kind="gh"
                className="end"
                disabled={busy}
                onClick={() => run(onRemove, t('removed'))}
              >
                {t('remove')}
              </Button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}

export function SkillForm({
  skill,
  onSave,
  ...rest
}: {
  skill: AgentDefinition['skills'][number] | undefined;
  may?: boolean;
  onClose(): void;
  onSave(skill: AgentDefinition['skills'][number]): Promise<unknown>;
  onRemove?: (() => Promise<unknown>) | undefined;
}) {
  const [name, setName] = useState(skill?.name ?? '');
  const [text, setText] = useState(skill?.text ?? '');
  return (
    <Editing
      wide
      title={skill?.name ?? t('new_skill')}
      onSave={() => onSave({ name, text })}
      {...rest}
    >
      <Field label={t('skill_name')}>
        <input
          className="inp"
          required
          maxLength={60}
          placeholder={t('skill_name_ex')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label={t('skill_text')} help={t('skill_text_tip')}>
        <textarea
          className="inp tall"
          required
          maxLength={20_000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
    </Editing>
  );
}

/** Changes part of an agent, the rest as it is. */
export function useAgentSave(agent: AgentWho) {
  const save = useDo<AgentDefinition>(
    (path, definition) => call('POST', `${path}/agents`, { id: agent.id, definition }),
    { then: ['work'], quiet: true },
  );
  return (patch: Partial<AgentDefinition>) =>
    save.mutateAsync({ ...agent.agent.definition, ...patch });
}

export type Setting = 'identity' | 'way' | 'rights' | 'thinks';
/** One of the settings of an agent, in its window. */
export function AgentSetting({
  agent,
  which,
  onClose,
}: {
  agent: AgentWho;
  which: Setting;
  onClose(): void;
}) {
  const [d, setD] = useState<AgentDefinition>(agent.agent.definition);
  const set = (patch: Partial<AgentDefinition>) => setD({ ...d, ...patch });
  const save = useAgentSave(agent);
  const { name, role, instructions, rights, access, thinks } = d;
  const patch = {
    identity: { name, role },
    way: { instructions },
    rights: { rights, access },
    thinks: { thinks },
  }[which];
  return (
    <Editing
      wide={which === 'way'}
      title={t(SETTING_TITLE[which])}
      onClose={onClose}
      onSave={() => save(patch)}
    >
      {which === 'identity' && (
        <>
          <Field label={t('its_name')}>
            <input
              className="inp"
              required
              maxLength={60}
              value={name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </Field>
          <Field label={t('what_it_does')}>
            <input
              className="inp"
              maxLength={200}
              value={role}
              onChange={(e) => set({ role: e.target.value })}
            />
          </Field>
        </>
      )}
      {which === 'way' && (
        <Field label={t('how_it_works')} help={t('how_it_works_tip')}>
          <textarea
            className="inp tall"
            maxLength={20_000}
            value={instructions}
            onChange={(e) => set({ instructions: e.target.value })}
          />
        </Field>
      )}
      {which === 'rights' && (
        <div>
          <p className="tx">{t('its_rights_tip')}</p>
          <RightsList value={rights} onChange={(next) => set({ rights: next })} />
          <div className="rg">
            <Icon name="table" />
            <span>
              <b>{t('the_base')}</b>
              <i>{t(`level_${access.level}_tip`)}</i>
            </span>
            <Seg
              small
              name={t('the_base')}
              value={access.level}
              onChange={(level) => set({ access: { ...access, level } })}
              options={[
                ['write', t('level_write')],
                ['propose', t('level_propose')],
                ['read', t('level_read')],
              ]}
            />
          </div>
        </div>
      )}
      {which === 'thinks' && <Thinks value={thinks} onChange={(next) => set({ thinks: next })} />}
    </Editing>
  );
}
export const SETTING_TITLE = {
  identity: 'name_and_role',
  way: 'how_it_works',
  rights: 'its_rights',
  thinks: 'where_it_thinks',
} as const;
