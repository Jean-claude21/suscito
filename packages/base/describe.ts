// The fields told to an agent.
import { type Field, isDerived, isUnique } from './fields.ts';
import { comesWhenShown } from './form.ts';
import { asField, expected } from './values.ts';

/** The fields as a JSON Schema: what an agent is asked to fill. */
export function asJsonSchema(fields: Field[]): Record<string, unknown> {
  const named = (key: string) => fields.find((f) => f.key === key)?.label ?? key;
  const one = (f: Field): Record<string, unknown> => {
    const start = 'start' in f ? f.start : undefined;
    const text = [
      f.label,
      f.help,
      expected(f),
      isUnique(f) && 'no two records have the same',
      f.show &&
        `asked only when ${f.show.map((c) => `${named(c.field)} ${said(c)}`).join(' and ')}`,
      start &&
        `left out, ${comesWhenShown(f) ? 'once asked ' : ''}it is ${'by' in start ? `taken from ${named(start.by)}` : 'now' in start ? (f.kind === 'date' ? 'today' : 'you') : JSON.stringify(start.value)}`,
    ]
      .filter(Boolean)
      .join('. ');
    if (isDerived(f))
      return {
        type: f.kind === 'number' ? 'number' : f.kind === 'lines' ? 'array' : 'string',
        readOnly: true,
        description: text,
      };
    switch (f.kind) {
      case 'lines':
        return {
          type: 'array',
          description: text,
          items: asJsonSchema(
            f.columns.map(
              (c) => ({ ...asField(c), ...('calc' in c && { calc: c.calc }) }) as Field,
            ),
          ),
        };
      case 'number':
        return { type: 'number', description: text };
      case 'checkbox':
        return { type: 'boolean', description: text };
      case 'choice': {
        const option = { type: 'string', enum: f.options };
        return f.multiple
          ? { type: 'array', items: option, description: text }
          : { ...option, description: text };
      }
      case 'file':
      case 'who':
      case 'link':
        return f.multiple
          ? { type: 'array', items: { type: 'string' }, description: text }
          : { type: 'string', description: text };
      default:
        return { type: 'string', description: text };
    }
  };
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map((f) => [f.key, one(f)])),
    required: fields.filter((f) => f.required && !f.show && !isDerived(f)).map((f) => f.key),
  };
}

const said = ({ is, value }: NonNullable<Field['show']>[number]) =>
  ({
    equal: `is ${value}`,
    not: `is not ${value}`,
    any: `is one of ${value}`,
    empty: 'is empty',
    filled: 'is filled',
  })[is];
