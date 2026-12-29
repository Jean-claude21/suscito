import { Button, Field, Icon, IconButton } from '@kete/ui';
import { useState } from 'react';
import { type SaidJ, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { Face, useTeam } from '../../shared/team.tsx';
import { Editing } from '../../shared/editing.tsx';
import { useGesture } from './marks.tsx';

const MOST = 6;

/** Everyone gives an opinion, then a person ends it. What was decided stays written. */
export function Vote({ said }: { said: SaidJ }) {
  const { me, mayWork, mayManage } = useCompany();
  const { who, nameOf } = useTeam();
  const gesture = useGesture(said);
  const { options, decided } = said.vote!;
  const votes = said.marks.filter((m) => m.voted);
  const of = (option: string) => votes.filter((v) => v.value === option);
  const mine = votes.find((v) => v.id === me.id)?.value;
  const most = Math.max(...options.map((o) => of(o.id).length));
  const first = options.filter((o) => of(o.id).length === most);
  /** What most chose; one's own opinion settles between equals. */
  const ahead = first.find((o) => o.id === mine) ?? first[0]!;
  const mayEnd = mayWork && (mayManage || said.actor.kind === 'agent' || said.actor.id === me.id);
  const busy = gesture.isPending;
  return (
    <section className="vt" aria-label={said.text}>
      <h3>{said.text}</h3>
      <div role="group" aria-label={t('your_opinion')}>
        {options.map((o) => {
          const all = of(o.id);
          return (
            <button
              key={o.id}
              type="button"
              className={decided?.option === o.id ? 'won' : mine === o.id ? 'on' : ''}
              aria-pressed={mine === o.id}
              disabled={!mayWork || !!decided || busy}
              onClick={() => gesture.mutate({ voice: mine === o.id ? null : o.id })}
            >
              <span className="vck">
                {(decided ? decided.option === o.id : mine === o.id) && (
                  <Icon name="check" size={13} />
                )}
              </span>
              <span>{o.label}</span>
              <span className="fcs" title={all.map(nameOf).join(', ')}>
                {all.slice(0, 5).map((v) => (
                  <Face key={v.id} who={who(v.id)} size={20} />
                ))}
              </span>
              <b aria-label={t('n_opinions', { n: all.length })}>{all.length || ''}</b>
            </button>
          );
        })}
      </div>
      {decided ? (
        <p className="tx">
          {t('decided_by', {
            what: options.find((o) => o.id === decided.option)!.label,
            name: nameOf(decided.by),
          })}
        </p>
      ) : (
        <footer>
          <p className="tx">
            {t(votes.length ? 'n_gave_opinion' : 'nobody_voted', { n: votes.length })}
          </p>
          {mayEnd && votes.length > 0 && (
            <Button busy={busy} onClick={() => gesture.mutate({ decide: ahead.id })}>
              {t('decide_on', { what: ahead.label })}
            </Button>
          )}
        </footer>
      )}
    </section>
  );
}

/** A question to all, and what they choose from. */
export function VoteForm({
  onClose,
  onAsk,
}: {
  onClose(): void;
  onAsk(vote: { question: string; options: string[] }): Promise<unknown>;
}) {
  const [question, ask] = useState('');
  const [options, set] = useState(['', '']);
  const given = options.map((o) => o.trim()).filter(Boolean);
  const twice = new Set(given.map((o) => o.toLowerCase())).size !== given.length;
  return (
    <Editing
      may
      title={t('ask_all')}
      action={t('send')}
      ready={!!question.trim() && given.length > 1 && !twice}
      onClose={onClose}
      onSave={() => onAsk({ question: question.trim(), options: given })}
    >
      <Field label={t('the_question')}>
        <input
          className="inp"
          required
          autoFocus
          maxLength={300}
          placeholder={t('question_ex')}
          value={question}
          onChange={(e) => ask(e.target.value)}
        />
      </Field>
      <div className="fd" role="group" aria-label={t('the_choices')}>
        <span>{t('the_choices')}</span>
        {options.map((o, i) => (
          <div key={i} className="opt">
            <input
              className="inp"
              maxLength={80}
              aria-label={t('choice_n', { n: i + 1 })}
              placeholder={t('choice_n', { n: i + 1 })}
              value={o}
              onChange={(e) => set(options.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {options.length > 2 && (
              <IconButton
                small
                icon="x"
                name={t('remove_named', { name: o || t('choice_n', { n: i + 1 }) })}
                onClick={() => set(options.filter((_, j) => j !== i))}
              />
            )}
          </div>
        ))}
        {options.length < MOST && (
          <Button kind="gh" icon="plus" className="add" onClick={() => set([...options, ''])}>
            {t('add_choice')}
          </Button>
        )}
      </div>
      {twice && (
        <p className="bad" role="alert">
          {t('same_twice')}
        </p>
      )}
    </Editing>
  );
}
