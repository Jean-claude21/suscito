// A page of an application, opened to people who have no account: what it asks, and its link.
import {
  Button,
  CopyLine,
  Dialog,
  Field,
  FormError,
  Icon,
  IconButton,
  Sure,
  tell,
  when,
} from '@kete/ui';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { call, useDo } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { type AskedField, formAt, type FormState, type FormText, useForm } from './api.ts';

const Optional = ({ name }: { name: string }) => (
  <>
    {name} <i>{t('optional')}</i>
  </>
);

interface At {
  app: string;
  page: string;
}

/** Whether the page is open to the world, and the way to change it. Only for whoever manages. */
export function PublicButton({ app, page }: At) {
  const { data } = useForm(app, page);
  const [setting, set] = useState(false);
  if (!data) return null;
  return (
    <>
      <Button icon="globe" onClick={() => set(true)}>
        {t(data.open ? 'form_open_now' : 'form_open')}
      </Button>
      {setting && <Settings app={app} page={page} now={data} onClose={() => set(false)} />}
    </>
  );
}

/** Under the form, for whoever manages: what came by the link, and what stops it. */
export function PublicState({ app, page }: At) {
  const { data } = useForm(app, page);
  if (!data?.open) return null;
  if (data.lacks.length)
    return (
      <p className="note" role="status">
        {t('form_stopped', { list: data.lacks.join(', ') })}
      </p>
    );
  return (
    <p className="tx">
      {data.received
        ? t('form_received', { n: data.received, when: when(data.last!) })
        : t('form_none_yet')}
    </p>
  );
}

function Settings({ app, page, now, onClose }: At & { now: FormState; onClose(): void }) {
  const [form, setForm] = useState<FormText>(now.form);
  const [sure, ask] = useState<'renew' | 'shut'>();
  const put = (more: Partial<FormText>) => setForm({ ...form, ...more });
  const options = { then: ['form'], quiet: true };
  const at = formAt(app, page);
  const save = useDo<boolean, FormState>(
    (path, open) => call('PUT', path + at, { form, open }),
    options,
  );
  const renew = useDo<void, FormState>((path) => call('POST', `${path}${at}/link`), {
    then: ['form'],
  });
  const keep = (open: boolean) =>
    save.mutate(open, {
      onSuccess: () => {
        tell(t(open === now.open ? 'saved' : open ? 'form_opened' : 'form_shut_done'));
        // Just opened: the link to give is what one came for.
        if (!open || now.open) onClose();
      },
    });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    keep(true);
  };
  const { url } = now;
  const link = useRef<HTMLElement>(null);
  // Opened from the foot of the form: the link to give stands at its head.
  useEffect(() => void link.current?.scrollIntoView({ block: 'center' }), [now.open]);
  return (
    <Dialog title={t('form_public')} wide onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        {now.open && url ? (
          <section ref={link} className="fo-link">
            <h3>{t('form_link')}</h3>
            <CopyLine name={t('form_link')} value={url} />
            <div className="row">
              <a className="btn" href={url} target="_blank" rel="noreferrer">
                <Icon name="newtab" size={15} />
                <span>{t('form_see')}</span>
              </a>
              <Button kind="gh" busy={renew.isPending} onClick={() => ask('renew')}>
                {t('form_renew')}
              </Button>
              <Button kind="gh" onClick={() => ask('shut')}>
                {t('form_close')}
              </Button>
            </div>
          </section>
        ) : (
          <p className="tx">{t('form_public_tip')}</p>
        )}
        {now.open && now.lacks.length > 0 && (
          <p className="note" role="status">
            {t('form_stopped', { list: now.lacks.join(', ') })}
          </p>
        )}
        <Field label={t('form_title')}>
          <input
            className="inp"
            required
            maxLength={120}
            value={form.title}
            onChange={(e) => put({ title: e.target.value })}
          />
        </Field>
        <Field label={<Optional name={t('form_intro')} />}>
          <textarea
            className="inp"
            rows={2}
            maxLength={2000}
            value={form.intro}
            onChange={(e) => put({ intro: e.target.value })}
          />
        </Field>
        <Asked now={now} fields={form.fields} onChange={(fields) => put({ fields })} />
        <Field label={t('form_purpose')}>
          <textarea
            className="inp"
            required
            rows={2}
            maxLength={600}
            placeholder={t('form_purpose_like')}
            value={form.purpose}
            onChange={(e) => put({ purpose: e.target.value })}
          />
        </Field>
        <Field label={t('form_contact')}>
          <input
            className="inp"
            type="email"
            required
            maxLength={200}
            value={form.contact}
            onChange={(e) => put({ contact: e.target.value })}
          />
        </Field>
        <Field label={<Optional name={t('form_thanks')} />}>
          <textarea
            className="inp"
            rows={2}
            maxLength={1000}
            value={form.thanks}
            onChange={(e) => put({ thanks: e.target.value })}
          />
        </Field>
        <FormError error={save.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={save.isPending}>
            {t(now.open ? 'save' : 'form_open')}
          </Button>
          {!now.open && (
            <Button kind="gh" onClick={() => keep(false)}>
              {t('form_keep_shut')}
            </Button>
          )}
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
      {sure && (
        <Sure
          title={t(sure === 'renew' ? 'form_renew' : 'form_close')}
          text={t(sure === 'renew' ? 'form_renew_tip' : 'form_close_tip')}
          action={t(sure === 'renew' ? 'form_renew' : 'form_close')}
          onClose={() => ask(undefined)}
          onYes={() => (sure === 'renew' ? renew.mutate() : keep(false))}
        />
      )}
    </Dialog>
  );
}

/** What is asked: chosen first, in the order in which it will be read. */
function Asked({
  now,
  fields,
  onChange,
}: {
  now: FormState;
  fields: AskedField[];
  onChange(fields: AskedField[]): void;
}) {
  const known = fields.filter((f) => now.offered.some((o) => o.key === f.key));
  const rest = now.offered.filter((o) => !fields.some((f) => f.key === o.key));
  const change = (key: string, more: Partial<AskedField>) =>
    onChange(known.map((f) => (f.key === key ? { ...f, ...more } : f)));
  const move = (at: number, by: number) =>
    onChange(known.toSpliced(at, 1).toSpliced(at + by, 0, known[at]!));
  return (
    <fieldset className="fo-asks">
      <legend>{t('form_asks')}</legend>
      <p className="tx">{t('form_asks_tip')}</p>
      <ul>
        {known.map((f, i) => {
          const own = now.offered.find((o) => o.key === f.key)!;
          return (
            <li key={f.key}>
              <div className="row">
                <input
                  className="inp"
                  required
                  maxLength={120}
                  aria-label={t('form_label_of', { name: own.label })}
                  value={f.label}
                  onChange={(e) => change(f.key, { label: e.target.value })}
                />
                <label className="yes">
                  <input
                    type="checkbox"
                    checked={f.required || own.required}
                    disabled={own.required}
                    onChange={(e) => change(f.key, { required: e.target.checked })}
                  />
                  {t('form_must')}
                </label>
                <span className="fo-move">
                  <IconButton
                    icon="up"
                    name={t('form_before', { name: f.label })}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    icon="down"
                    name={t('form_after', { name: f.label })}
                    disabled={i === known.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <IconButton
                    icon="x"
                    name={t('remove_named', { name: f.label })}
                    disabled={own.required}
                    onClick={() => onChange(known.filter((x) => x.key !== f.key))}
                  />
                </span>
              </div>
              <input
                className="inp"
                maxLength={200}
                aria-label={t('form_help_of', { name: own.label })}
                placeholder={t('form_help')}
                value={f.help}
                onChange={(e) => change(f.key, { help: e.target.value })}
              />
            </li>
          );
        })}
      </ul>
      {rest.length > 0 && (
        <div className="row fo-rest">
          {rest.map(({ key, label, help, required }) => (
            <Button
              key={key}
              icon="plus"
              onClick={() => onChange([...known, { key, label, help, required }])}
            >
              {label}
            </Button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
