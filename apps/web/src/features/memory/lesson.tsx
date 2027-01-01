import { Button, Dialog, FormError, fullDate, Icon, tell } from '@kete/ui';
import { Link } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, type LessonJ, useCompany, useDo } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { Whose } from './asked.tsx';

type Agent = { id: string; name: string };

/** One thing kept, in a line. */
export function LessonLine({ lesson, onOpen }: { lesson: LessonJ; onOpen(): void }) {
  const from = useFrom(lesson);
  return (
    <button type="button" className="line lsn" onClick={onOpen}>
      <Icon name="brain" />
      <span>
        <b>{lesson.text}</b>
        <i>{from}</i>
      </span>
    </button>
  );
}
/** « Nora, dans Atelier Lune » */
function useFrom({ actor, caseTitle }: LessonJ) {
  const { who } = useTeam();
  const name = who(actor.id)?.name ?? t('someone_gone');
  return caseTitle ? t('lesson_from_case', { name, title: caseTitle }) : name;
}

/** Reads one thing kept, writes it again, or a new one. `agent`: whose page one is on. */
export function LessonDialog({
  lesson,
  agent,
  onClose,
}: {
  lesson?: LessonJ | undefined;
  /** Null: every agent. */
  agent: Agent | null;
  onClose(): void;
}) {
  const { id: company, mayManage } = useCompany();
  const { who } = useTeam();
  const [text, setText] = useState(lesson?.text ?? '');
  const [whose, setWhose] = useState<'me' | 'everyone'>(
    (lesson ? lesson.agent : agent) ? 'me' : 'everyone',
  );
  const done = (said: 'did_keep' | 'did_forget') => ({
    onSuccess: () => {
      tell(t(said));
      onClose();
    },
  });
  const save = useDo<object>((path, given) => call('POST', `${path}/lessons`, given), {
    then: ['lessons'],
    quiet: true,
  });
  const forget = useDo<void>((path) => call('DELETE', `${path}/lessons/${lesson!.id}`), {
    then: ['lessons'],
    soon: true,
  });
  const send = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(
      {
        ...(lesson && { id: lesson.id }),
        text,
        agent: whose === 'me' ? (agent?.id ?? lesson?.agent) : null,
      },
      done('did_keep'),
    );
  };
  return (
    <Dialog title={t(lesson ? 'lesson' : 'new_lesson')} onClose={onClose}>
      <form className="ed" onSubmit={send}>
        {mayManage ? (
          <>
            <textarea
              className="inp"
              rows={3}
              maxLength={500}
              required
              aria-label={t('lesson')}
              placeholder={t('lesson_example')}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            {agent && <Whose name={agent.name} value={whose} onChange={setWhose} />}
          </>
        ) : (
          <p className="asis">{text}</p>
        )}
        {lesson && (
          <div className="tx">
            {lesson.because && <p>{t('lesson_because', { why: lesson.because })}</p>}
            {lesson.outside && <p>{t('lesson_outside')}</p>}
            <p>
              {t('lesson_kept_by', {
                name: who(lesson.decidedBy?.id ?? null)?.name ?? t('someone_gone'),
                at: fullDate(lesson.decidedAt!),
              })}
            </p>
            {lesson.case && (
              <Link
                className="lnk"
                {...(lesson.caseKind === 'talk'
                  ? { to: '/c/$company/talks/$talk', params: { company, talk: lesson.case } }
                  : { to: '/c/$company/cases/$case', params: { company, case: lesson.case } })}
              >
                {t('lesson_source')}
              </Link>
            )}
          </div>
        )}
        <FormError error={save.error} />
        {mayManage && (
          <div className="row">
            <Button type="submit" kind="pri" busy={save.isPending} disabled={!text.trim()}>
              {t(lesson ? 'save' : 'keep_it')}
            </Button>
            {lesson && (
              <Button
                kind="gh"
                busy={forget.isPending}
                onClick={() => forget.mutate(undefined, done('did_forget'))}
              >
                {t('forget_it')}
              </Button>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}
