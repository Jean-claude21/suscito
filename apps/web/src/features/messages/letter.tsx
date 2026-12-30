// One exchange: who did what of it, what was written on both sides, and what waits for a word.
import { Button, CopyButton, FileRow, Icon, Loading, PageHead, Problem, when } from '@kete/ui';
import { Link, useParams } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { fullDate, has, t } from '../../i18n/index.ts';
import { call, cardOf, type Story, useCompany, useDo, useStory } from '../../shared/api.ts';
import { useMay } from '../../shared/rights.ts';
import { Face, type Auto, useTeam, type Who } from '../../shared/team.tsx';
import { RequestCard } from '../requests/index.ts';
import { Closed } from '../rights/index.ts';
import './letters.css';
import { addressIn, nameIn, useLetter, type WholeLetter } from './data.ts';

/** Nothing is open: what one finds here. */
export function MailStart() {
  const { seesCases } = useMay();
  if (!seesCases) return <Closed page="cases" />;
  return (
    <div className="sc">
      <div className="hello">
        <h2>{t('choose_letter')}</h2>
        <p className="tx">{t('choose_letter_tip')}</p>
      </div>
    </div>
  );
}

export function LetterPage() {
  const { letter: id } = useParams({ strict: false }) as { letter: string };
  const { id: company } = useCompany();
  const { onCases: mayWork, seesCases } = useMay();
  const team = useTeam();
  const { data: letter, error, refetch } = useLetter(id);
  const { data: story } = useStory(id);
  const act = useDo<{ do: 'take_up' | 'seen' | 'done' }>(
    (path, given) => call('POST', `${path}/letters/${id}`, given),
    { then: ['letters', 'case', 'cases', 'requests'] },
  );
  if (!seesCases) return <Closed page="cases" />;
  if (error)
    return (
      <>
        <PageHead title={t('mail')} />
        <Problem error={error} retry={() => void refetch()} />
      </>
    );
  if (!letter || !story || !team.loaded) return <Loading />;
  const asks = story.requests.filter((r) => r.state === 'open');
  /** Nobody took it: only a person can say that it is done. */
  const alone = letter.group === 'read' && (!letter.aside || !!letter.aside.back) && !asks.length;
  const busy = story.runs.filter((r) => r.state === 'running' || r.state === 'ready');
  return (
    <>
      <PageHead title={letter.title}>
        <span className={`ltg g-${letter.group}`}>{t(`letter_${letter.group}`)}</span>
      </PageHead>
      <div className="sc">
        <div className="ltp">
          <Path story={story} />
          {letter.aside && !letter.aside.back && (
            <SetAside
              letter={letter}
              may={mayWork}
              busy={act.isPending}
              onDo={(what) => act.mutate({ do: what })}
            />
          )}
          {letter.records.length > 0 && (
            <p className="lrec">
              {letter.records.map((r) => (
                <Link
                  key={r.id}
                  className="btn"
                  to="/c/$company/base/$model/$record"
                  params={{ company, model: r.model, record: r.id }}
                >
                  <Icon name="table" size={13} />
                  {r.title}
                </Link>
              ))}
            </p>
          )}
          <Written story={story} />
          {asks.length > 0 && (
            <div className="dl">
              {asks.map((r) => (
                <RequestCard key={r.id} ask={r} open inCase />
              ))}
            </div>
          )}
          {letter.group === 'busy' &&
            busy.map((r) => (
              <p key={r.id} className="doing1" role="status">
                <Face who={team.who(r.agent ?? '')} size={22} />
                {t('works_on_it', { who: team.who(r.agent ?? '')?.name ?? '' })}
              </p>
            ))}
          {alone && mayWork && (
            <div className="todo1">
              <Icon name="mail" />
              <span>
                <b>{t('nobody_reads_it')}</b>
                <i>{t('nobody_reads_it_tip')}</i>
              </span>
              <Button busy={act.isPending} onClick={() => act.mutate({ do: 'done' })}>
                {t('mark_done')}
              </Button>
            </div>
          )}
          <p className="tx">
            <Link className="lnk" to="/c/$company/cases/$case" params={{ company, case: id }}>
              {t('see_whole_case')}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}

function SetAside({
  letter,
  may,
  busy,
  onDo,
}: {
  letter: WholeLetter;
  may: boolean;
  busy: boolean;
  onDo(what: 'take_up' | 'seen'): void;
}) {
  const { why, text, seen } = letter.aside!;
  const order = why === 'order';
  const [title, tip] = [`aside_is_${why}`, `aside_is_${why}_tip`];
  return (
    <div className={`todo1 ${order ? 'bad' : ''}`} role="status">
      <Icon name={order ? 'shield' : 'eye'} />
      <span>
        <b>{t(has(title) ? title : 'aside_is_other')}</b>
        <i>{[text, has(tip) && t(tip)].filter(Boolean).join(' ')}</i>
      </span>
      {may && order && !seen && (
        <Button kind="pri" busy={busy} onClick={() => onDo('seen')}>
          {t('mark_read')}
        </Button>
      )}
      {may && (
        <Button busy={busy} kind={order ? 'gh' : ''} onClick={() => onDo('take_up')}>
          {t('treat_it_anyway')}
        </Button>
      )}
    </div>
  );
}

type Line = { key: string; at: string; who: Who | Auto | undefined; text: string };
/** Who did what of it, in the order it was done. */
function Path({ story }: { story: Story }) {
  const { who, work, holding } = useTeam();
  const lines: Line[] = [];
  const add = (key: string, at: string, by: Who | Auto | undefined, text: string) =>
    lines.push({ key, at, who: by, text });
  for (const run of story.runs) {
    if (run.state !== 'done') continue;
    const step = work!.attributions.find((a) => a.id === run.attribution)?.definition;
    const given = story.facts.find((f) => f.run === run.id);
    // What it says it did, in its own words, when it says it.
    const words = step?.result.fields.find((f) => f.kind === 'text')?.key;
    // Its step is gone, once it no longer reads this address: what it said then stays.
    const said = step
      ? words && given?.values[words]
      : Object.values(given?.values ?? {}).find((v) => typeof v === 'string');
    const by = run.agent ? who(run.agent) : holding(step?.does ? 'auto' : (step?.holder.id ?? ''));
    add(run.id, run.ended ?? run.created, by, typeof said === 'string' ? said : run.name);
  }
  for (const r of story.requests) {
    if (r.kind !== 'action' || !r.answer || !r.answeredBy) continue;
    const key = `letter_did_${(r.answer as { do: string }).do}`;
    if (has(key)) add(r.id, r.answeredAt ?? r.at, who(r.answeredBy.id), t(key));
  }
  const { aside } = story.case;
  if (aside) {
    add('aside', aside.at, who(aside.by.id) ?? holding('auto'), t('letter_did_aside'));
    if (aside.back) add('back', aside.back.at, who(aside.back.by.id), t('letter_did_back'));
    if (aside.seen) add('seen', aside.seen.at, who(aside.seen.by.id), t('letter_did_seen'));
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.at.localeCompare(b.at));
  return (
    <ol className="path1">
      {lines.map((l) => (
        <li key={l.key}>
          <Face who={l.who} size={22} />
          <span>
            {l.who && <b>{l.who.name} </b>}
            {l.text}
          </span>
          <time dateTime={l.at} title={fullDate(l.at)}>
            {when(l.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}

/** What was written on both sides. What waits for a word is not there yet. */
function Written({ story }: { story: Story }) {
  const { path, name } = useCompany();
  const { who } = useTeam();
  const sheets: { key: string; at: string; view: ReactNode; of?: string | undefined }[] = [];
  const cards = (ids: unknown) =>
    story.files.filter((f) => [ids ?? []].flat().includes(f.id)).map((f) => cardOf(path, f));
  for (const f of story.facts) {
    if (f.name !== 'message') continue;
    const v = f.values as Record<string, string>;
    // Taken up again by someone: it is the same letter.
    if (f.actor.kind === 'person' && sheets.some((s) => s.of === v.text)) continue;
    const left = (f.values.files_left_out ?? []) as string[];
    sheets.push({
      key: f.id,
      at: f.at,
      of: v.text,
      view: (
        <Sheet
          face={
            <span className="hu ini">
              {nameIn(v.from ?? '')
                .slice(0, 1)
                .toUpperCase()}
            </span>
          }
          name={nameIn(v.from ?? '')}
          sub={[addressIn(v.from ?? ''), v.box && t('to_address', { address: v.box })]
            .filter(Boolean)
            .join(' ')}
          at={f.at}
          text={v.text ?? ''}
          files={cards(f.values.files)}
        >
          {left.length > 0 && (
            <p className="warn">{t('files_left_out', { list: left.join(', ') })}</p>
          )}
        </Sheet>
      ),
    });
  }
  for (const a of story.actions) {
    if (a.name !== 'send_message' || a.state !== 'done') continue;
    const v = a.input as Record<string, string>;
    const kept = a.way === 'draft';
    const agent = story.runs.find((r) => r.id === a.run)?.agent;
    // It left when someone agreed, which may be long after it was written.
    const at = story.requests.find((r) => r.action === a.id)?.answeredAt ?? a.at;
    sheets.push({
      key: a.id,
      at,
      view: (
        <Sheet
          mine
          face={<Face who={who(agent ?? '')} size={28} />}
          name={kept ? t('answer_kept') : name}
          sub={t(kept ? 'answer_kept_for' : 'sent_to', { address: v.to ?? '' })}
          at={at}
          text={v.text ?? ''}
          files={cards(a.input.files)}
          copy={kept}
        />
      ),
    });
  }
  sheets.sort((a, b) => a.at.localeCompare(b.at));
  return sheets.map((s) => <div key={s.key}>{s.view}</div>);
}
function Sheet({
  face,
  name,
  sub,
  at,
  text,
  files,
  mine,
  copy,
  children,
}: {
  face: ReactNode;
  name: string;
  sub: string;
  at: string;
  text: string;
  files: ReturnType<typeof cardOf>[];
  mine?: boolean;
  copy?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className={`letter ${mine ? 'mine' : ''}`} aria-label={name}>
      <header>
        {face}
        <span>
          <b>{name}</b>
          <i>{sub}</i>
        </span>
        {copy && <CopyButton text={text} />}
        <time dateTime={at} title={fullDate(at)}>
          {when(at)}
        </time>
      </header>
      <p className="asis">{text}</p>
      {files.length > 0 && <FileRow files={files} />}
      {children}
    </section>
  );
}
