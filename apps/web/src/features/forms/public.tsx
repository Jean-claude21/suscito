// What someone without an account sees: the words of a company, a few questions, and nothing of it.
import { Button, FormError, Icon, Loading } from '@kete/ui';
import type { Field, Value, Values } from '@kete/base';
import { isShown } from '@kete/base/form';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiError, call } from '../../shared/api.ts';
import { drafts } from '../../shared/keep.ts';
import { Mark } from '../../shared/mark.tsx';
import { t } from '../../i18n/index.ts';
import { Input } from '../base/index.ts';
import { LocaleSwitch, ThemeSwitch } from '../../shell.tsx';
import type { GivenForm } from './api.ts';

/** The server takes nothing sooner after a page was opened. */
const SOONEST = 2200;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export function PublicForm() {
  const { token } = useParams({ strict: false }) as { token: string };
  const [turn, setTurn] = useState(0);
  const { data, error } = useQuery({
    queryKey: ['public-form', token],
    queryFn: () => call<GivenForm>('GET', `/forms/${token}`),
    // Read once: what one fills in does not change under one's hands.
    staleTime: Infinity,
    retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status === 404),
  });
  useEffect(() => {
    if (data) document.title = data.title;
  }, [data?.title]);
  if (error)
    return (
      <Frame>
        <h1>{t('form_shut')}</h1>
        <p>
          {error instanceof ApiError && error.code === 'form_closed'
            ? t('form_shut_tip')
            : t('form_unread')}
        </p>
      </Frame>
    );
  if (!data) return <Loading />;
  return (
    <Frame form={data}>
      <Fill key={turn} token={token} form={data} onAgain={() => setTurn(turn + 1)} />
    </Frame>
  );
}

function Frame({ form, children }: { form?: GivenForm; children: ReactNode }) {
  return (
    <div className="pub fo-page">
      <header className="pubh">
        {form && (
          <span className="fo-name">
            {form.logo && <img src={form.logo} alt="" />}
            <b>{form.name}</b>
          </span>
        )}
        <div className="tr">
          <LocaleSwitch />
          <ThemeSwitch />
        </div>
      </header>
      <main className="narrow">{children}</main>
      <footer className="pubf">
        <nav className="lgl" aria-label={t('legal')}>
          <Link className="brand" to="/" aria-label={t('home')}>
            <Mark />
            {t('form_made_with')}
          </Link>
          <Link to="/legal/$page" params={{ page: 'privacy' }}>
            {t('legal_privacy')}
          </Link>
          <Link to="/legal/$page" params={{ page: 'notice' }}>
            {t('legal_notice')}
          </Link>
          <a
            href={`mailto:contact@kete.digital?subject=${encodeURIComponent(`${t('form_report')} ${location.pathname}`)}`}
          >
            {t('form_report')}
          </a>
        </nav>
      </footer>
    </div>
  );
}

const began = (key: string): Values => {
  try {
    return JSON.parse(drafts.read(key) || '{}') as Values;
  } catch {
    return {};
  }
};

function Fill({ token, form, onAgain }: { token: string; form: GivenForm; onAgain(): void }) {
  const key = `form:${token}`;
  const [values, set] = useState<Values>(() => began(key));
  const [once] = useState(() => crypto.randomUUID());
  const [state, setState] = useState<{ busy?: boolean; error?: unknown; thanks?: string }>({});
  const ticket = useRef({ is: form.ticket, at: Date.now() });
  const website = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => done.current?.focus(), [state.thanks]);
  const change = (f: Field, value: Value | undefined) => {
    const next = { ...values };
    if (value === undefined) delete next[f.key];
    else next[f.key] = value;
    set(next);
    drafts.write(key, JSON.stringify(next));
  };
  const asked = form.fields.filter((f) => isShown(f, values));
  const send = async (): Promise<{ thanks: string }> => {
    await wait(Math.max(0, ticket.current.at + SOONEST - Date.now()));
    const shown = asked.flatMap((f) => (f.key in values ? [[f.key, values[f.key]]] : []));
    return call('POST', `/forms/${token}`, {
      once,
      ticket: ticket.current.is,
      values: Object.fromEntries(shown) as object,
      website: website.current?.value ?? '',
    });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const { thanks } = await send().catch(async (error: unknown) => {
        if (!(error instanceof ApiError && error.code === 'ticket_old')) throw error;
        // Left open since yesterday: what was written is not lost for it.
        const { ticket: is } = await call<GivenForm>('GET', `/forms/${token}`);
        ticket.current = { is, at: Date.now() };
        return send();
      });
      drafts.write(key, '');
      setState({ thanks });
    } catch (error) {
      setState({ error });
    }
  };
  if (state.thanks !== undefined)
    return (
      <>
        <h1 ref={done} tabIndex={-1}>
          <Icon name="check" size={22} /> {t('form_sent')}
        </h1>
        {state.thanks && <p className="fo-text">{state.thanks}</p>}
        <Button onClick={onAgain}>{t('form_again')}</Button>
      </>
    );
  const refused =
    state.error instanceof ApiError
      ? ((state.error.details.problems as { key: string }[] | undefined) ?? [])
      : [];
  return (
    <>
      <h1>{form.title}</h1>
      {form.intro && <p className="fo-text">{form.intro}</p>}
      <form className="ed" onSubmit={(e) => void submit(e)}>
        {asked.map((f) => (
          <Input
            key={f.key}
            plain
            field={f}
            value={values[f.key]}
            onChange={(value) => change(f, value)}
          />
        ))}
        {/* Out of sight, and out of the way of the keyboard and of screen readers. */}
        <input
          ref={website}
          className="fo-web"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />
        <p className="tx">
          <span className="fo-text">{form.purpose}</span> {t('form_write_to', { name: form.name })}{' '}
          <a className="lnk" href={`mailto:${form.contact}`}>
            {form.contact}
          </a>
          . {t('form_kept_here')}{' '}
          <Link className="lnk" to="/legal/$page" params={{ page: 'privacy' }} target="_blank">
            {t('legal_privacy')}
          </Link>
          . {t('form_no_secret')}
        </p>
        <FormError error={state.error} />
        {refused.length > 0 && (
          <p className="bad">
            {refused
              .map((p) => form.fields.find((f) => f.key === p.key)?.label ?? p.key)
              .join(', ')}
          </p>
        )}
        <div className="row">
          <Button type="submit" kind="pri" busy={!!state.busy}>
            {t('send')}
          </Button>
        </div>
      </form>
    </>
  );
}
