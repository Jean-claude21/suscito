import { Button, Dialog, Field, FormError, Loading, tell } from '@kete/ui';
import { useState } from 'react';
import { useCompany, useMembers } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import { type AbsenceJ, useAbsences, useAbsenceText, useAway, useBack } from './data.ts';

const today = () => new Date().toLocaleDateString('sv');

/** Who stands in, and the two days. Both may be left empty: from now, and until one is back. */
function Fields({ person, was, onDone }: { person: string; was?: AbsenceJ; onDone?(): void }) {
  const { me } = useCompany();
  const { data: members = [] } = useMembers();
  const able = members.filter((m) => m.id !== person && m.role !== 'reader');
  const [standIn, choose] = useState(was?.standIn ?? '');
  const [from, setFrom] = useState(was?.from ?? '');
  const [until, setUntil] = useState(was?.until ?? '');
  const away = useAway(person);
  if (!able.length) return <p className="tx">{t('away_alone')}</p>;
  return (
    <form
      className="awf"
      onSubmit={(e) => {
        e.preventDefault();
        away.mutate(
          { standIn, from: from || null, until: until || null },
          { onSuccess: () => (tell(t('saved')), onDone?.()) },
        );
      }}
    >
      <Field label={t(person === me.id ? 'away_label' : 'away_label_they')}>
        <select className="inp" required value={standIn} onChange={(e) => choose(e.target.value)}>
          <option value="">{t('choose')}</option>
          {able.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="two">
        <Field label={t('away_from')} help={t('away_from_tip')}>
          <input
            className="inp"
            type="date"
            value={from}
            max={until || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label={t('away_until')} help={t('away_until_tip')}>
          <input
            className="inp"
            type="date"
            value={until}
            min={from > today() ? from : today()}
            onChange={(e) => setUntil(e.target.value)}
          />
        </Field>
      </div>
      <FormError error={away.error} />
      <div className="row">
        <Button type="submit" kind="pri" busy={away.isPending}>
          {t(was ? 'save' : 'away_set')}
        </Button>
      </div>
    </form>
  );
}

/** The absence of someone: set, changed, ended. */
export function AwaySetting({ person }: { person: string }) {
  const { me } = useCompany();
  const { data: members } = useMembers();
  const { data: all } = useAbsences();
  const said = useAbsenceText();
  const back = useBack();
  const [changing, change] = useState(false);
  if (!all || !members) return <Loading />;
  const now = all.find((a) => a.person === person);
  if (!now) return <Fields person={person} />;
  const name = members.find((m) => m.id === now.standIn)?.name ?? '';
  return (
    <>
      <div className="awn">
        <p>
          <b>{said(now, name)}</b>
        </p>
        <div className="row">
          <Button kind="pri" busy={back.isPending} onClick={() => back.mutate(person)}>
            {t(!now.beganAt ? 'away_give_up' : person === me.id ? 'i_am_back' : 'is_back')}
          </Button>
          <Button aria-expanded={changing} onClick={() => change(!changing)}>
            {t('change')}
          </Button>
        </div>
      </div>
      {changing && <Fields person={person} was={now} onDone={() => change(false)} />}
    </>
  );
}

/** Said by who manages, for someone who left without saying it. */
export function AwayDialog({
  person,
  name,
  onClose,
}: {
  person: string;
  name: string;
  onClose(): void;
}) {
  return (
    <Dialog title={t('absence_of', { name })} onClose={onClose}>
      <p className="tx">{t('away_tip_they')}</p>
      <AwaySetting person={person} />
    </Dialog>
  );
}
