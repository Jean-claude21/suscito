// The company itself: what it is called, and its end.
import { Button, Dialog, Field, FormError, tell } from '@kete/ui';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, useState } from 'react';
import { t } from '../../i18n/index.ts';
import { call, client, useCompany, useDo } from '../../shared/api.ts';

const typed = (e: FormEvent<HTMLFormElement>, name: string) => {
  e.preventDefault();
  return String(new FormData(e.currentTarget).get(name)).trim();
};

export function TheCompany() {
  const { name } = useCompany();
  const [ending, end] = useState(false);
  const rename = useDo<string>((path, given) => call('POST', `${path}/name`, { name: given }), {
    quiet: true,
  });
  return (
    <>
      <form
        className="ed"
        key={name}
        onSubmit={(e) =>
          rename.mutate(typed(e, 'name'), {
            onSuccess: () => {
              tell(t('saved'));
              void client.invalidateQueries({ queryKey: ['me'] });
            },
          })
        }
      >
        <Field label={t('company_name')} help={t('company_name_tip')}>
          <input className="inp" name="name" required maxLength={80} defaultValue={name} />
        </Field>
        <FormError error={rename.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={rename.isPending}>
            {t('save')}
          </Button>
        </div>
      </form>
      <>
        <h2>{t('end_company')}</h2>
        <p className="tx">{t('end_company_tip')}</p>
        <Button onClick={() => end(true)}>{t('end_company_go')}</Button>
      </>
      {ending && <End onClose={() => end(false)} />}
    </>
  );
}

function End({ onClose }: { onClose(): void }) {
  const { name } = useCompany();
  const go = useNavigate();
  const [given, give] = useState('');
  const end = useDo<void>((path) => call('POST', `${path}/erase`, { name: given.trim() }), {
    quiet: true,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    end.mutate(undefined, {
      onSuccess: async () => {
        await go({ to: '/start' });
        await client.invalidateQueries({ queryKey: ['me'] });
        tell(t('company_ended', { name }));
      },
    });
  };
  return (
    <Dialog title={t('end_company_sure', { name })} onClose={onClose}>
      <form className="ed" onSubmit={submit}>
        <p>{t('end_company_what')}</p>
        <Field label={t('write_its_name', { name })}>
          <input
            className="inp"
            autoComplete="off"
            value={given}
            onChange={(e) => give(e.target.value)}
          />
        </Field>
        <FormError error={end.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={end.isPending} disabled={given.trim() !== name}>
            {t('end_company_yes')}
          </Button>
          <Button onClick={onClose}>{t('cancel')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
