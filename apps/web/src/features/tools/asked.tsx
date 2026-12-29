import { t } from '../../i18n/index.ts';

const readable = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);

/** What an agent is about to send to a service: all of it, as it will leave. */
export function ToolInput({ values }: { values: Record<string, unknown> }) {
  let input: Record<string, unknown> = {};
  try {
    input = JSON.parse(String(values.input)) as Record<string, unknown>;
  } catch {
    // Not ours to read: shown as it is below.
    input = { '': values.input };
  }
  const parts = Object.entries(input);
  return (
    <>
      <p className="tx">{t('tool_leaves_for', { service: String(values.service ?? '') })}</p>
      {!!parts.length && (
        <dl className="vals">
          {parts.map(([name, value]) => (
            <div key={name}>
              <dt>{name.replaceAll('_', ' ')}</dt>
              <dd className="asis">{readable(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}
