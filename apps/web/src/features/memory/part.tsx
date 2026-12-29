import { IconButton, Part } from '@kete/ui';
import { useState } from 'react';
import { t } from '../../i18n/index.ts';
import { type LessonJ, useCompany, useLessons } from '../../shared/api.ts';
import { LessonDialog, LessonLine } from './lesson.tsx';

/** Some of what is kept: that of an agent, or of all of them. */
export function Kept({
  title,
  lessons,
  agent,
  help,
  page,
}: {
  page?: boolean;
  title: string;
  lessons: LessonJ[];
  agent: { id: string; name: string } | null;
  help?: string | undefined;
}) {
  const { mayManage } = useCompany();
  const [open, setOpen] = useState<LessonJ | 'new' | null>(null);
  return (
    <Part
      title={title}
      count={lessons.length}
      level={page ? 'h2' : 'h3'}
      action={
        mayManage && (
          <IconButton small icon="plus" name={t('new_lesson')} onClick={() => setOpen('new')} />
        )
      }
    >
      {lessons.length ? (
        <div className="lines">
          {lessons.map((l) => (
            <LessonLine key={l.id} lesson={l} onOpen={() => setOpen(l)} />
          ))}
        </div>
      ) : (
        help && <p className="tx">{help}</p>
      )}
      {open && (
        <LessonDialog
          lesson={open === 'new' ? undefined : open}
          agent={agent}
          onClose={() => setOpen(null)}
        />
      )}
    </Part>
  );
}

/** What an agent keeps in mind for itself. */
export function MemoryPart({
  agent,
  page,
}: {
  agent: { id: string; name: string };
  page?: boolean;
}) {
  const { data } = useLessons();
  if (!data) return null;
  return (
    <Kept
      page={!!page}
      title={t('memory')}
      lessons={data.filter((l) => l.agent === agent.id)}
      agent={agent}
      help={t('memory_none', { name: agent.name })}
    />
  );
}
