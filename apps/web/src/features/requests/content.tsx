// What is asked, as one reads it before deciding.
import { Markdown } from '@kete/ui';
import type { Field, Values } from '@kete/base';
import { Link } from '@tanstack/react-router';
import { ApiError, type AskJ, useCompany, useModels } from '../../shared/api.ts';
import { errorText } from '@kete/ui';
import { has, t } from '../../i18n/index.ts';
import { ToolInput } from '../tools/index.ts';
import { Shown, ValueList } from '../base/index.ts';
import { AccessContent } from '../rights/index.ts';
import { LessonContent } from '../memory/index.ts';
import { SkillChangeContent } from '../skills/index.ts';
import { TrustContent } from '../trust/index.ts';
import { type Body, isTool } from './body.ts';
import { Effects } from './effects.tsx';
import { PieceShown } from './piece.tsx';
import { Version } from './versions.tsx';

export const Content = ({ ask }: { ask: AskJ }) => (
  <>
    <Version ask={ask} />
    {(ask.body as Body).shown && <p className="tx">{t('trust_shown')}</p>}
    <Whole ask={ask} />
  </>
);

function Whole({ ask }: { ask: AskJ }) {
  const body = ask.body as Body;
  if (ask.kind === 'lesson') return <LessonContent ask={ask} />;
  if (ask.kind === 'skill') return <SkillChangeContent ask={ask} />;
  if (ask.kind === 'trust') return <TrustContent ask={ask} />;
  if (ask.kind === 'access') return <AccessContent ask={ask} />;
  if (body.piece) return <PieceShown piece={body.piece} />;
  if (ask.kind === 'change')
    return <Effects effects={body.effects ?? []} reason={body.title ?? ''} />;
  if (ask.kind === 'action' && isTool(body)) return <ToolInput values={body.values ?? {}} />;
  if (ask.kind === 'trouble') return <Trouble body={body} />;
  if (ask.kind === 'action' && body.action === 'send_message')
    return (
      <>
        {body.just && <p className="tx">{t('does_not_leave')}</p>}
        <Mail values={body.values ?? {}} fields={body.fields} />
      </>
    );
  return (
    <>
      {body.purpose && <Markdown text={body.purpose} hand />}
      {body.step && <Step step={body.step} />}
      {body.values && (
        <ValueList fields={body.fields ?? []} values={body.values} own={ask.kind === 'action'} />
      )}
    </>
  );
}

/** What goes with it, to be opened before one says yes. */
export const With = ({ values, fields = [] }: { values: Values; fields?: Field[] | undefined }) =>
  fields.map(
    (f) =>
      f.kind === 'file' && values[f.key] && <Shown key={f.key} field={f} value={values[f.key]} />,
  );
const Mail = ({ values, fields }: { values: Values; fields?: Field[] | undefined }) => (
  <div className="mail">
    <p>
      <b>{String(values.subject ?? '')}</b>
    </p>
    <p className="asis">{String(values.text ?? '')}</p>
    <With values={values} fields={fields} />
  </div>
);

/** What would be made or changed, before one says yes. */
function Step({ step }: { step: NonNullable<Body['step']> }) {
  const { id: company } = useCompany();
  const { data: models = [] } = useModels();
  const model = models.find((m) => m.id === step.model)?.name ?? '';
  if (step.does === 'change')
    return (
      <p>
        <Link
          className="lnk"
          to="/c/$company/base/$model/$record"
          params={{ company, model: step.model, record: step.record! }}
        >
          {t('would_change', { model })}
        </Link>
      </p>
    );
  return (
    <>
      <p>{t('would_make', { n: step.titles.length, model })}</p>
      {step.titles.length > 1 && (
        <ul className="ttl">
          {step.titles.map((title, i) => (
            <li key={i}>{title || '…'}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Trouble({ body }: { body: Body }) {
  if (body.problem === 'step_failed')
    return (
      <>
        <p>{t('problem_step_failed')}</p>
        <Reason body={body} />
      </>
    );
  const tool = isTool(body);
  const why = `error_${body.detail}`;
  const key = tool && has(why) ? why : `problem_${body.problem}${tool ? '_tool' : ''}`;
  return (
    <>
      <p>{t(has(key) ? key : 'problem_agent_error')}</p>
      {body.values &&
        (tool ? (
          <ToolInput values={body.values} />
        ) : (
          <Mail values={body.values} fields={body.fields} />
        ))}
      {body.detail && (
        <details>
          <summary>{t('technical_detail')}</summary>
          <pre>{body.detail}</pre>
        </details>
      )}
    </>
  );
}

/** Why, in the words of any other refusal. */
function Reason({ body }: { body: Body }) {
  const { code = 'unexpected', details } = body;
  const { data: models = [] } = useModels();
  const made = body.fields?.find((f) => f.kind === 'link');
  const fields = models.find((m) => made?.kind === 'link' && m.id === made.model)?.fields ?? [];
  const problems = (details?.problems as { key: string }[] | undefined)?.map(
    (p) => fields.find((f) => f.key === p.key)?.label ?? p.key,
  );
  return (
    <p className="warn">
      {errorText(new ApiError(code, 409, details))}
      {!!problems?.length && ` (${problems.join(', ')})`}
    </p>
  );
}
