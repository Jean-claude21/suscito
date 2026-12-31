import { Button, Field, FormError, PageHead } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { type AgentJ, call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { AgentFace } from '../../shared/face.tsx';

/** Two answers are enough to talk to someone. The rest comes when it is needed. */
export function Hire({ look }: { look: number }) {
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
