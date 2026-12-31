import { Button, Field, FormError, Markdown, tell } from '@kete/ui';
import { Writing } from '@kete/writing';
import { type FormEvent, useRef, useState } from 'react';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { drafts } from '../../shared/keep.ts';
import { type AgentWho, useAgentSave } from './forms.tsx';
import { type Parts, PARTS, partsOf, same, textOf, withoutHead } from './instructions.ts';

const MOST = 20_000;
export const partTitles = () => ({
  mission: t('way_mission'),
  steps: t('way_steps'),
  done: t('way_done'),
  never: t('way_never'),
  examples: t('way_examples'),
});

/** Writes how an agent works, part by part, beside what it will read. */
export function WayForm({ agent, onClose }: { agent: AgentWho; onClose(): void }) {
  const from = agent.agent.definition.instructions;
  const key = `way:${agent.id}`;
  const [parts, setParts] = useState<Parts>(() => {
    const kept = drafts.read(key);
    return kept ? (JSON.parse(kept) as Parts) : partsOf(from);
  });
  /** As it was before something was written in one go: one gesture brings it back. */
  const [before, setBefore] = useState<Parts | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const save = useAgentSave(agent);
  const titles = partTitles();
  const text = textOf(parts, from, titles);
  const over = text.length > MOST;

  // What was written while a sentence was being drafted is not lost either.
  const latest = useRef(parts);
  latest.current = parts;
  const change = (next: Parts) => {
    setParts(next);
    drafts.write(key, same(next, partsOf(from)) ? '' : JSON.stringify(next));
  };
  const all = (next: Parts) => {
    setBefore(latest.current);
    change(next);
    setProblem(null);
  };
  const leave = () => {
    drafts.write(key, '');
    onClose();
  };
  const bring = async (picked: File | undefined) => {
    if (!picked) return;
    if (picked.size > MOST * 4) return setProblem(t('way_file_long'));
    const read = await new Response(picked)
      .arrayBuffer()
      .then((b) => new TextDecoder('utf-8', { fatal: true }).decode(b))
      .catch(() => null);
    const said = read && withoutHead(read).trim();
    if (!said || said.includes('\0')) return setProblem(t('way_file_unreadable'));
    all(partsOf(said));
  };
  const keep = () => {
    if (over) return;
    setBusy(true);
    save({ instructions: text }).then(
      () => {
        tell(t('saved'));
        leave();
      },
      (e: unknown) => {
        setError(e);
        setBusy(false);
      },
    );
  };
  return (
    <div className="way-ed">
      <header>
        <h2>{t('way_of', { name: agent.name })}</h2>
        <div className="row">
          <Button icon="file" onClick={() => file.current!.click()}>
            {t('way_bring')}
          </Button>
          <Button onClick={leave}>{t('cancel')}</Button>
          <Button kind="pri" busy={busy} disabled={over} onClick={keep}>
            {t('save')}
          </Button>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          accept=".md,.txt,.markdown,text/markdown,text/plain"
          aria-label={t('way_bring')}
          onChange={(e) => {
            void bring(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </header>
      <div className="way-w">
        <Draft agent={agent} now={text} may={!over} onDraft={all} />
        {before && (
          <p className="way-back" role="status">
            {t('way_filled')}{' '}
            <button
              type="button"
              className="lnk"
              onClick={() => {
                change(before);
                setBefore(null);
              }}
            >
              {t('way_undo')}
            </button>
          </p>
        )}
        {problem && (
          <p className="bad" role="alert">
            {problem}
          </p>
        )}
        {PARTS.map((p) => (
          <Writing
            key={p}
            label={titles[p]}
            help={t(`way_${p}_tip`)}
            rows={p === 'steps' ? 4 : 2}
            value={parts[p]}
            onChange={(next) => change({ ...parts, [p]: next })}
          />
        ))}
        {over && (
          <p className="bad" role="alert">
            {t('way_long', { n: text.length, max: MOST })}
          </p>
        )}
        <FormError error={error} />
      </div>
      <section className="way-r" aria-label={t('way_read', { name: agent.name })}>
        <h3>{t('way_read', { name: agent.name })}</h3>
        {text.trim() ? <Markdown text={text} hand /> : <p className="tx">{t('way_none_yet')}</p>}
      </section>
    </div>
  );
}

/** One says it in a sentence; what comes back fills the parts, and is read before it is kept. */
function Draft({
  agent,
  now,
  may,
  onDraft,
}: {
  agent: AgentWho;
  now: string;
  may: boolean;
  onDraft(parts: Parts): void;
}) {
  const { me } = useCompany();
  const [said, setSaid] = useState('');
  const write = useDo<void, Parts>(
    (path) => call('POST', `${path}/drafts`, { what: 'way', agent: agent.id, said, now }),
    { quiet: true },
  );
  if (!me.sorts) return null;
  const go = (e: FormEvent) => {
    e.preventDefault();
    if (!may || said.trim().length < 3) return;
    write.mutate(undefined, {
      onSuccess: (parts) => {
        onDraft(parts);
        setSaid('');
      },
    });
  };
  return (
    <form className="way-say" onSubmit={go}>
      <Field label={t('way_say')} help={t('way_say_tip')}>
        <span className="sayit">
          <input
            className="inp"
            maxLength={2000}
            placeholder={t('way_say_ex')}
            value={said}
            disabled={write.isPending}
            onChange={(e) => setSaid(e.target.value)}
          />
          <Button type="submit" busy={write.isPending} disabled={!may || said.trim().length < 3}>
            {t(write.isPending ? 'drafting' : 'draft_it')}
          </Button>
        </span>
      </Field>
      <FormError error={write.error} />
    </form>
  );
}
