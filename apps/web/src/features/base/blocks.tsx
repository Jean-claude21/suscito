// Sections made ready: chosen from a list, or kept from what one made.
import type { Block, BlockField, Rule } from '@kete/base';
import { detached, READY_BLOCKS } from '@kete/base/blocks';
import { Button, Dialog, Field, FormError, IconButton, Problem, tell } from '@kete/ui';
import { useState } from 'react';
import { t, useLocale } from '../../i18n/index.ts';
import { call, useBlocks, useDo, useModels } from '../../shared/api.ts';
import { CurrencyPick } from './pickers.tsx';

/** The currency this company counts in, as far as its models say. */
const useCurrency = () =>
  useModels()
    .data?.flatMap((m) => m.fields)
    .flatMap((f) =>
      f.kind === 'money'
        ? [f.currency]
        : f.kind === 'lines'
          ? f.columns.flatMap((c) => (c.kind === 'money' ? [c.currency] : []))
          : [],
    )[0];

export function BlockPicker({
  onPick,
  onClose,
}: {
  onPick(block: Block, currency: string): void;
  onClose(): void;
}) {
  const lang = useLocale();
  const own = useBlocks();
  const usual = useCurrency();
  const [chosen, choose] = useState<string>();
  const currency = chosen ?? usual ?? 'EUR';
  const drop = useDo<string>((path, id) => call('DELETE', `${path}/blocks/${id}`), {
    then: ['blocks'],
  });
  const line = (b: Block, mine: boolean) => (
    <li key={b.id}>
      <button type="button" data-first onClick={() => onPick(b, currency)}>
        <b>{b.name}</b>
        <span>{b.about || b.fields.map((f) => f.label).join(', ')}</span>
      </button>
      {mine && (
        <IconButton
          icon="trash"
          name={t('delete_block', { name: b.name })}
          onClick={() => drop.mutate(b.id)}
        />
      )}
    </li>
  );
  return (
    <Dialog title={t('add_block')} onClose={onClose}>
      <p className="tx">{t('blocks_tip')}</p>
      {!!own.data?.length && (
        <>
          <h3>{t('blocks_own')}</h3>
          <ul className="blks">{own.data.map((b) => line(b, true))}</ul>
          <h3>{t('blocks_ready')}</h3>
        </>
      )}
      {own.error && <Problem error={own.error} retry={() => void own.refetch()} />}
      <ul className="blks">{READY_BLOCKS(lang).map((b) => line(b, false))}</ul>
      <CurrencyPick value={currency} onChange={choose} />
    </Dialog>
  );
}

/** A section, kept for the next models. */
export function KeepBlock({
  name: given,
  fields,
  rules,
  onClose,
}: {
  name: string;
  fields: BlockField[];
  rules: Rule[];
  onClose(): void;
}) {
  const [name, setName] = useState(given);
  const [about, setAbout] = useState('');
  const keep = useDo<object>((path, block) => call('POST', `${path}/blocks`, block), {
    then: ['blocks'],
    quiet: true,
  });
  return (
    <Dialog title={t('keep_block')} onClose={onClose}>
      <form
        className="ed"
        onSubmit={(e) => {
          e.preventDefault();
          keep.mutate(
            { name, about, fields: detached(fields), rules },
            { onSuccess: () => (tell(t('block_kept')), onClose()) },
          );
        }}
      >
        <p className="tx">{t('keep_block_tip', { list: fields.map((f) => f.label).join(', ') })}</p>
        <Field label={t('block_name')}>
          <input
            className="inp"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t('block_about')}>
          <input
            className="inp"
            maxLength={200}
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          />
        </Field>
        <FormError error={keep.error} />
        <div className="row">
          <Button type="submit" kind="pri" busy={keep.isPending}>
            {t('save')}
          </Button>
          <Button kind="gh" onClick={onClose}>
            {t('cancel')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
