// A first skill, written by an agent that had none: read, made one's own, given.
import { Button, FormError, Markdown } from '@kete/ui';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { useTeam } from '../../shared/team.tsx';
import type { ChangeJ } from './api.ts';
import { type Draft, SkillFields } from './fields.tsx';

export function FirstSkill({ change }: { change: ChangeJ }) {
  const { who } = useTeam();
  return (
    <>
      <section>
        <h3>{t('skill_about')}</h3>
        <p>{change.about}</p>
      </section>
      <section>
        <h3>{t('skill_text')}</h3>
        <Markdown text={change.text} />
      </section>
      {change.state === 'proposed' && change.agent && (
        <p className="tx">{t('skill_first_for', { who: who(change.agent)?.name ?? '' })}</p>
      )}
    </>
  );
}

/** Written as one does it oneself, before it is given. */
export function FirstWritten({
  change,
  busy,
  error,
  onSave,
  onClose,
}: {
  change: ChangeJ;
  busy: boolean;
  error: Error | null;
  onSave(draft: Draft): void;
  onClose(): void;
}) {
  const { name, about, text } = change;
  const [draft, setDraft] = useState<Draft>({ name, about, text });
  return (
    <form
      className="ed"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSave(draft);
      }}
    >
      <SkillFields value={draft} onChange={setDraft} />
      <FormError error={error} />
      <div className="row">
        <Button type="submit" kind="pri" busy={busy} disabled={!draft.text.trim()}>
          {t('skill_first_give')}
        </Button>
        <Button kind="gh" onClick={onClose}>
          {t('cancel')}
        </Button>
      </div>
    </form>
  );
}
