// What must stay true of a model's records, in the words of whoever writes it.
import type { Breaches, Condition, Field as ModelField, FieldInput, Rule } from '@kete/base';
import { Button, Field, IconButton } from '@kete/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { call, useCompany } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import type { Draft } from './fields-editor.tsx';
import { begin, complete, Filter } from './filter.tsx';

/** While it is written, a rule names a field by its draft: a new one has no key yet. */
export type RuleDraft = Rule;
export const newRule = (): RuleDraft => ({
  key: crypto.randomUUID(),
  name: '',
  when: [],
  hold: [],
});

/** Without what named a field that left. */
export const pruned = (rules: RuleDraft[], drafts: Draft[]): RuleDraft[] => {
  const here = (c: Condition) =>
    drafts.some((d) => d.id === c.field) && (!c.than || drafts.some((d) => d.id === c.than));
  return rules.map((r) => ({ ...r, when: r.when.filter(here), hold: r.hold.filter(here) }));
};

/** The rules as kept: fields by their key, and only conditions written to the end. */
export function fromRules(rules: RuleDraft[], keyOf: (id: string) => string): Rule[] {
  const said = (list: Condition[]) =>
    list
      .filter(complete)
      .map((c) => ({ ...c, field: keyOf(c.field), ...(c.than ? { than: keyOf(c.than) } : {}) }));
  return rules.map((r) => ({ ...r, when: said(r.when), hold: said(r.hold) }));
}

/** What the real records say, a moment after one stops writing. */
export function useBreaches(model: string | undefined, fields: FieldInput[], rules: Rule[]) {
  const { id, path } = useCompany();
  const whole = rules
    .filter((r) => r.hold.length)
    .map((r) => ({ ...r, name: r.name.trim() || '-' }));
  const now = JSON.stringify({ fields, rules: whole });
  const [asked, ask] = useState(now);
  useEffect(() => {
    const later = setTimeout(() => ask(now), 400);
    return () => clearTimeout(later);
  }, [now]);
  const worth = whole.length > 0 || fields.some((f) => 'unique' in f && f.unique);
  const { data } = useQuery({
    queryKey: [id, 'check', model, asked],
    queryFn: () =>
      call<{ rules: Record<string, Breaches>; unique: Record<string, Breaches> }>(
        'POST',
        `${path}/models/${model}/check`,
        JSON.parse(asked),
      ),
    enabled: !!model && worth,
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
    // Half written, it is refused: there is simply nothing to say yet.
    retry: false,
  });
  return worth ? data : undefined;
}

/** How many real records do not follow, and some of them. */
export function Breach({ of, unique = false }: { of: Breaches | undefined; unique?: boolean }) {
  if (!of) return null;
  const list = of.records.map((r) => r.title).join(', ');
  const more = of.count > of.records.length ? '…' : '';
  return (
    <p className={of.count ? 'bad' : 'tx'} role="status">
      {of.count
        ? `${t(`${unique ? 'doubles' : 'breaches'}_${of.count === 1 ? 'one' : 'other'}`, { n: of.count })} ${list}${more}`
        : t(unique ? 'no_doubles' : 'no_breaches')}
    </p>
  );
}

export function RulesEditor({
  drafts,
  rules,
  said,
  onChange,
}: {
  drafts: Draft[];
  rules: RuleDraft[];
  said: Record<string, Breaches> | undefined;
  onChange(next: RuleDraft[]): void;
}) {
  // A field that has no name yet cannot be chosen by it.
  const fields = drafts
    .filter((d) => d.label.trim())
    .map((d) => ({ ...d, key: d.id }) as unknown as ModelField);
  const set = (key: string, patch: Partial<RuleDraft>) =>
    onChange(rules.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const first = fields.find((f) => f.key !== 'title') ?? fields[0];
  return (
    <section className="arules" aria-label={t('rules')}>
      <h3>{t('rules')}</h3>
      {!rules.length && <p className="tx">{t('rules_tip')}</p>}
      {rules.map((r) => (
        <fieldset key={r.key} className="arule">
          <legend className="sr">{r.name || t('new_rule')}</legend>
          <div>
            <Field label={t('rule_name')}>
              <input
                className="inp"
                required
                maxLength={160}
                placeholder={t('rule_example')}
                value={r.name}
                onChange={(e) => set(r.key, { name: e.target.value })}
              />
            </Field>
            <IconButton
              icon="trash"
              name={t('remove_rule', { name: r.name })}
              onClick={() => onChange(rules.filter((x) => x.key !== r.key))}
            />
          </div>
          <div>
            <h4>{t('rule_hold')}</h4>
            <Filter
              name={t('rule_hold')}
              fields={fields}
              where={r.hold}
              most={5}
              impersonal
              pairs
              onChange={(hold) => set(r.key, { hold })}
            />
          </div>
          {r.when.length ? (
            <div>
              <h4>{t('rule_when')}</h4>
              <Filter
                name={t('rule_when')}
                fields={fields}
                where={r.when}
                most={5}
                impersonal
                pairs
                onChange={(when) => set(r.key, { when })}
              />
            </div>
          ) : (
            <Button
              kind="gh"
              disabled={!first}
              onClick={() => set(r.key, { when: [begin(first!, true)] })}
            >
              {t('rule_add_when')}
            </Button>
          )}
          {r.hold.some(complete) && <Breach of={said?.[r.key]} />}
        </fieldset>
      ))}
      <Button
        icon="plus"
        disabled={!first || rules.length >= 20}
        onClick={() =>
          onChange([...rules, { ...newRule(), hold: [{ field: first!.key, is: 'filled' }] }])
        }
      >
        {t('add_rule')}
      </Button>
    </section>
  );
}
