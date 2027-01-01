// One address: who reads what comes, what they may do of it, and what never enters.
import { Button, Field, Loading, PageHead, Seg, Sure, tell } from '@kete/ui';
import { useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { type Key, t } from '../../i18n/index.ts';
import { call, useCompany, useDo } from '../../shared/api.ts';
import { useTeam } from '../../shared/team.tsx';
import { type Settings, useBoxes } from './data.ts';
import { BackToConnections } from './join.tsx';
import { ReaderPick } from './reader.tsx';

type Rules = Settings['rules'];
const RULES: { [K in keyof Rules]: Rules[K][] } = {
  sort: ['alone', 'ask'],
  draft: ['alone', 'never'],
  known: ['ask', 'alone', 'never'],
  fresh: ['ask', 'never'],
};
const NAMES = { alone: 'by_itself_short', ask: 'after_a_word', never: 'never' } as const;

export function BoxPage() {
  const { box: id } = useParams({ strict: false }) as { box: string };
  const { id: company } = useCompany();
  const go = useNavigate();
  const { who } = useTeam();
  const { data } = useBoxes();
  const [leaving, leave] = useState(false);
  const box = data?.boxes.find((b) => b.id === id);
  const kept = { then: ['mail', 'work'], line: `mail:${id}` };
  const give = useDo<string | null>(
    (path, reader) => call('PUT', `${path}/mail/${id}`, { reader }),
    kept,
  );
  const change = useDo<Settings>(
    (path, settings) => call('PUT', `${path}/mail/${id}`, { settings }),
    kept,
  );
  // What was just chosen, until it is kept: the next choice starts from it.
  const [asked, ask] = useState<Settings>();
  const remove = useDo<void>((path) => call('DELETE', `${path}/mail/${id}`), {
    then: ['mail', 'work'],
  });
  if (!data) return <Loading />;
  if (!box?.settings)
    return (
      <>
        <PageHead title={t('address_gone')} back={<BackToConnections />} />
      </>
    );
  const settings = asked ?? box.settings;
  const set = (more: Partial<Settings>) => {
    const next = { ...settings, ...more };
    ask(next);
    change.mutate(
      next,
      // Said for the last one asked only.
      { onSuccess: () => tell(t('saved')), onSettled: () => ask(undefined) },
    );
  };
  const reader = who(box.reader ?? '')?.name;
  return (
    <>
      <PageHead title={box.address} back={<BackToConnections />}>
        <Button kind="gh" onClick={() => leave(true)}>
          {t('stop_reading')}
        </Button>
      </PageHead>
      <div className="sc">
        <div className="col w ed">
          <ReaderPick
            value={box.reader}
            onChange={(next) => give.mutate(next, { onSuccess: () => tell(t('saved')) })}
          />
          {reader && (
            <section>
              <h2>{t('what_they_do_of_it', { who: reader })}</h2>
              <ul className="rls">
                {(Object.keys(RULES) as (keyof Rules)[]).map((key) => (
                  <li key={key}>
                    <span>
                      <b>{t(`mail_rule_${key}`)}</b>
                      {TIPS[key] && <i>{t(TIPS[key])}</i>}
                    </span>
                    <Seg
                      small
                      name={t(`mail_rule_${key}`)}
                      options={RULES[key].map((v): [Rules[keyof Rules], string] => [
                        v,
                        t(NAMES[v]),
                      ])}
                      value={settings.rules[key]}
                      onChange={(v) => set({ rules: { ...settings.rules, [key]: v } })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h2>{t('what_is_set_aside')}</h2>
            <p className="lead">{t('what_is_set_aside_tip')}</p>
            <div className="asd">
              {(['ad', 'automatic'] as const).map((kind) => (
                <label key={kind} className="yes">
                  <input
                    type="checkbox"
                    checked={settings.aside[kind]}
                    onChange={(e) =>
                      set({ aside: { ...settings.aside, [kind]: e.target.checked } })
                    }
                  />
                  {t(`aside_${kind}s`)}
                </label>
              ))}
              <label className="yes">
                <input type="checkbox" checked disabled />
                {t('aside_orders')}
              </label>
            </div>
          </section>
          <Never list={settings.never} onSave={(never) => set({ never })} />
        </div>
      </div>
      {leaving && (
        <Sure
          title={t('stop_reading')}
          text={t('stop_reading_tip')}
          action={t('stop_reading')}
          onYes={() =>
            remove.mutate(undefined, {
              onSuccess: () => void go({ to: '/c/$company/connections', params: { company } }),
            })
          }
          onClose={() => leave(false)}
        />
      )}
    </>
  );
}
const TIPS: Partial<Record<keyof Rules, Key>> = {
  known: 'mail_rule_known_tip',
  fresh: 'mail_rule_fresh_tip',
};

/** Kept when one leaves the field, as the rest of this page is. */
function Never({ list, onSave }: { list: string[]; onSave(list: string[]): void }) {
  const said = list.join(', ');
  const save = (value: string) => {
    const next = value.split(/[\s,;]+/).filter(Boolean);
    if (next.join(', ') !== said) onSave(next);
  };
  return (
    <Field label={t('never_read')} help={t('never_read_tip')}>
      <input
        key={said}
        className="inp"
        defaultValue={said}
        placeholder={t('never_read_example')}
        onBlur={(e) => save(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save(e.currentTarget.value)}
      />
    </Field>
  );
}
