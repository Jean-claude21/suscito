// What is asked, as one reads it before deciding.
import { Markdown } from '@kete/ui';
import type { Values } from '@kete/base';
import type { AskJ } from '../../shared/api.ts';
import { has, t } from '../../i18n/index.ts';
import { ToolInput } from '../tools/index.ts';
import { ValueList } from '../base/index.ts';
import { AccessContent } from '../rights/index.ts';
import { LessonContent } from '../memory/index.ts';
import { type Body, isTool } from './body.ts';
import { Effects } from './effects.tsx';
import { PieceShown } from './piece.tsx';
import { Version } from './versions.tsx';

export const Content = ({ ask }: { ask: AskJ }) => (
  <>
    <Version ask={ask} />
    <Whole ask={ask} />
  </>
);

function Whole({ ask }: { ask: AskJ }) {
  const body = ask.body as Body;
  if (ask.kind === 'lesson') return <LessonContent ask={ask} />;
  if (ask.kind === 'access') return <AccessContent ask={ask} />;
  if (body.piece) return <PieceShown piece={body.piece} />;
  if (ask.kind === 'change')
    return <Effects effects={body.effects ?? []} reason={body.title ?? ''} />;
  if (ask.kind === 'action' && isTool(body)) return <ToolInput values={body.values ?? {}} />;
  if (ask.kind === 'trouble') return <Trouble body={body} />;
  if (ask.kind === 'action' && body.action === 'send_message')
    return <Mail values={body.values ?? {}} />;
  return (
    <>
      {body.purpose && <Markdown text={body.purpose} hand />}
      {body.values && (
        <ValueList fields={body.fields ?? []} values={body.values} own={ask.kind === 'action'} />
      )}
    </>
  );
}

const Mail = ({ values }: { values: Values }) => (
  <div className="mail">
    <p>
      <b>{String(values.subject ?? '')}</b>
    </p>
    <p className="said">{String(values.text ?? '')}</p>
  </div>
);

function Trouble({ body }: { body: Body }) {
  const tool = isTool(body);
  const why = `error_${body.detail}`;
  const key = tool && has(why) ? why : `problem_${body.problem}${tool ? '_tool' : ''}`;
  return (
    <>
      <p>{t(has(key) ? key : 'problem_agent_error')}</p>
      {body.values && (tool ? <ToolInput values={body.values} /> : <Mail values={body.values} />)}
      {body.detail && (
        <details>
          <summary>{t('technical_detail')}</summary>
          <pre>{body.detail}</pre>
        </details>
      )}
    </>
  );
}
