// How the documents of a table look, beside a real one.
import { Button, Empty, Field, IconButton, Loading, Problem, Seg, tell } from '@kete/ui';
import { type ReactNode, useRef, useState } from 'react';
import { ApiError, type ModelJ, useModels, useRecords, useSend } from '../../shared/api.ts';
import { t } from '../../i18n/index.ts';
import {
  type HeadJ,
  type PaperJ,
  useCalm,
  useFirst,
  useKeepHead,
  useKeepPaper,
  useMade,
  usePapers,
} from './api.ts';
import { asLogo } from './logo.ts';
import { Sheets } from './sheets.tsx';

/** `choice`: which table, chosen by whoever shows this. */
export function PaperSettings({ model, choice }: { model: ModelJ; choice: ReactNode }) {
  const { data, error, refetch } = usePapers();
  if (error) return <Problem error={error} retry={() => void refetch()} />;
  if (!data) return <Loading />;
  const paper = data.papers[model.id];
  return paper ? (
    <Editing
      key={model.id}
      model={model}
      choice={choice}
      first={paper}
      head={data.head}
      company={data.company}
    />
  ) : (
    <None model={model} choice={choice} />
  );
}

/** Its records are not given to anyone outside yet. */
function None({ model, choice }: { model: ModelJ; choice: ReactNode }) {
  const first = useFirst();
  const keep = useKeepPaper();
  return (
    <div className="sc">
      <div className="col w">
        <p className="lead">{t('papers_tip')}</p>
        <div className="ed narrow2">{choice}</div>
        <Empty>
          <p>{t('paper_none', { name: model.name })}</p>
          <Button
            kind="pri"
            icon="file"
            busy={first.isPending || keep.isPending}
            onClick={() =>
              first.mutate(model.id, {
                onSuccess: (paper) => keep.mutate({ model: model.id, paper }),
              })
            }
          >
            {t('paper_begin')}
          </Button>
        </Empty>
      </div>
    </div>
  );
}

function Editing({
  model,
  choice,
  first,
  head: headFirst,
  company,
}: {
  model: ModelJ;
  choice: ReactNode;
  first: PaperJ;
  head: HeadJ;
  company: string;
}) {
  const [paper, setPaper] = useState(first);
  const [head, setHead] = useState(headFirst);
  const kept = useRef({ paper: first, head: headFirst });
  // A logo takes a moment to leave: what is written meanwhile is not lost.
  const last = useRef(headFirst);
  const keepPaper = useKeepPaper();
  const keepHead = useKeepHead();
  const { data: models = [] } = useModels();
  const list = useRecords({ model: model.id, order: { by: 'created', down: true }, limit: 20 });
  const records = list.data?.pages.flatMap((p) => p.records) ?? [];
  const [chosen, choose] = useState<string>();
  const shown = chosen ?? records[0]?.id;
  // A name is asked for: while it is empty, the page shows what is kept.
  const calm = useCalm({ head, paper: { ...paper, title: paper.title.trim() || first.title } });
  const { data: made, error } = useMade(shown, calm);

  /** Seen at once; kept when one leaves what they write, or at once for what is chosen. */
  const put = (next: Partial<PaperJ>, now = true) => {
    const all = { ...paper, ...next };
    setPaper(all);
    if (now) save(all);
  };
  const save = (all = paper) => {
    const good = all.title.trim() ? all : { ...all, title: kept.current.paper.title };
    if (good !== all) setPaper(good);
    if (same(good, kept.current.paper)) return;
    kept.current.paper = good;
    keepPaper.mutate({ model: model.id, paper: good });
  };
  const putHead = (next: Partial<HeadJ>, now = true) => {
    const all = { ...last.current, ...next };
    last.current = all;
    setHead(all);
    if (now) saveHead(all);
  };
  const saveHead = (all = last.current) => {
    if (same(all, kept.current.head)) return;
    const before = kept.current.head;
    kept.current.head = all;
    keepHead.mutate(all, {
      onError: () => {
        kept.current.head = before;
        last.current = before;
        setHead(before);
      },
    });
  };

  const live = model.fields.filter((f) => !f.archived);
  const links = live.filter((f) => f.kind === 'link');
  const may = live.filter(
    (f) => !['file', 'serial'].includes(f.kind) && f.key !== 'title' && f.key !== paper.to,
  );
  const inside = paper.fields.flatMap((key) => may.find((f) => f.key === key) ?? []);
  const outside = may.filter((f) => !paper.fields.includes(f.key));
  const move = (at: number, by: number) => {
    const keys = inside.map((f) => f.key);
    [keys[at], keys[at + by]] = [keys[at + by]!, keys[at]!];
    put({ fields: keys });
  };
  const nameOf = (id: string) => models.find((m) => m.id === id)?.name ?? '';

  return (
    <div className="paper2">
      <div className="paper2-p" role="region" tabIndex={0} aria-label={t('paper_shown')}>
        {!shown && list.data ? (
          <Empty>{t('paper_no_record')}</Empty>
        ) : error ? (
          <Problem error={error} />
        ) : (
          made && <Sheets made={made} />
        )}
      </div>
      <aside aria-label={t('documents')}>
        <div className="ed">
          {choice}
          {records.length > 1 && (
            <Field label={t('paper_example')}>
              <select className="inp" value={shown} onChange={(e) => choose(e.target.value)}>
                {records.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <section className="ed">
          <h2>{t('paper_of', { name: model.name })}</h2>
          <Field label={t('paper_title')}>
            <input
              className="inp"
              required
              maxLength={60}
              value={paper.title}
              onChange={(e) => put({ title: e.target.value }, false)}
              onBlur={() => save()}
            />
          </Field>
          {links.length > 0 && (
            <Field label={t('paper_for')} help={t('paper_for_tip')}>
              <select
                className="inp"
                value={paper.to ?? ''}
                onChange={(e) => {
                  const to = e.target.value || null;
                  put({ to, fields: paper.fields.filter((key) => key !== to) });
                }}
              >
                <option value="">{t('nobody')}</option>
                {links.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.kind === 'link' && nameOf(f.model) !== f.label
                      ? `${f.label} (${nameOf(f.model)})`
                      : f.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <fieldset>
            <legend>{t('paper_shows')}</legend>
            <ul className="shows2">
              {inside.map((f, i) => (
                <li key={f.key}>
                  <label className="yes">
                    <input
                      type="checkbox"
                      checked
                      onChange={() =>
                        put({ fields: inside.filter((x) => x !== f).map((x) => x.key) })
                      }
                    />
                    <span>{f.label}</span>
                  </label>
                  <IconButton
                    small
                    icon="up"
                    name={t('up_named', { name: f.label })}
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    small
                    icon="down"
                    name={t('down_named', { name: f.label })}
                    disabled={i === inside.length - 1}
                    onClick={() => move(i, 1)}
                  />
                </li>
              ))}
              {outside.map((f) => (
                <li key={f.key}>
                  <label className="yes">
                    <input
                      type="checkbox"
                      checked={false}
                      onChange={() => put({ fields: [...inside.map((x) => x.key), f.key] })}
                    />
                    <span>{f.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <Earlier model={model} paper={paper} put={put} save={save} />
          <Field label={t('paper_end')} help={t('paper_end_tip')}>
            <textarea
              className="inp"
              rows={3}
              maxLength={4000}
              value={paper.end}
              onChange={(e) => put({ end: e.target.value }, false)}
              onBlur={() => save()}
            />
          </Field>
          <Field label={t('paper_sign')} help={t('paper_sign_tip')}>
            <input
              className="inp"
              maxLength={200}
              value={paper.sign}
              onChange={(e) => put({ sign: e.target.value }, false)}
              onBlur={() => save()}
            />
          </Field>
        </section>
        <section className="ed">
          <h2>{t('paper_all')}</h2>
          <p className="tx">{t('paper_all_tip')}</p>
          <Logo logo={head.logo} onChange={(logo) => putHead({ logo })} />
          <Field label={t('paper_name')}>
            <input
              className="inp"
              maxLength={120}
              placeholder={company}
              value={head.name}
              onChange={(e) => putHead({ name: e.target.value }, false)}
              onBlur={() => saveHead()}
            />
          </Field>
          <Field label={t('paper_color')}>
            <input
              className="inp clr2"
              type="color"
              value={head.color}
              onChange={(e) => putHead({ color: e.target.value }, false)}
              onBlur={() => saveHead()}
            />
          </Field>
          <Field label={t('paper_foot')} help={t('paper_foot_tip')}>
            <textarea
              className="inp"
              rows={3}
              maxLength={600}
              value={head.foot}
              onChange={(e) => putHead({ foot: e.target.value }, false)}
              onBlur={() => saveHead()}
            />
          </Field>
          <div className="fd">
            <span>{t('paper_lang')}</span>
            <Seg
              name={t('paper_lang')}
              value={head.lang}
              onChange={(lang) => putHead({ lang })}
              options={[
                ['fr', 'Français'],
                ['en', 'English'],
              ]}
            />
          </div>
        </section>
        <Button
          kind="gh"
          icon="x"
          busy={keepPaper.isPending}
          onClick={() =>
            // What shows this is gone once it is done: it is said all the same.
            void keepPaper.mutateAsync({ model: model.id, paper: null }).then(
              () =>
                tell(t('paper_gone', { name: model.name }), () =>
                  keepPaper.mutate({ model: model.id, paper: kept.current.paper }),
                ),
              () => {},
            )
          }
        >
          {t('paper_remove')}
        </Button>
      </aside>
    </div>
  );
}

/** Recalls the documents of this table that share a link with this one, and came before. */
function Earlier({
  model,
  paper,
  put,
  save,
}: {
  model: ModelJ;
  paper: PaperJ;
  put(next: Partial<PaperJ>, now?: boolean): void;
  save(): void;
}) {
  const live = model.fields.filter((f) => !f.archived);
  const serial = live.find((f) => f.kind === 'serial');
  const links = live.filter((f) => f.kind === 'link' && !f.multiple);
  const { earlier } = paper;
  if (!serial || !links.length) return null;
  const may = live.filter((f) => !['file', 'lines'].includes(f.kind) && f.key !== earlier?.by);
  return (
    <>
      <Field label={t('paper_earlier')} help={t('paper_earlier_tip')}>
        <select
          className="inp"
          value={earlier?.by ?? ''}
          onChange={(e) => {
            const by = e.target.value;
            const total = live.findLast((f) => f.kind === 'money' && 'calc' in f && f.calc);
            put({
              earlier: by
                ? {
                    label: earlier?.label ?? t('paper_earlier_name'),
                    by,
                    fields: (earlier?.fields ?? [serial.key, ...(total ? [total.key] : [])]).filter(
                      (key) => key !== by,
                    ),
                  }
                : null,
            });
          }}
        >
          <option value="">{t('paper_earlier_none')}</option>
          {links.map((f) => (
            <option key={f.key} value={f.key}>
              {f.label}
            </option>
          ))}
        </select>
      </Field>
      {earlier && (
        <>
          <Field label={t('paper_earlier_label')}>
            <input
              className="inp"
              required
              maxLength={60}
              value={earlier.label}
              onChange={(e) => put({ earlier: { ...earlier, label: e.target.value } }, false)}
              onBlur={() =>
                earlier.label.trim()
                  ? save()
                  : put({ earlier: { ...earlier, label: t('paper_earlier_name') } })
              }
            />
          </Field>
          <fieldset>
            <legend>{t('paper_earlier_shows')}</legend>
            {may.map((f) => {
              const on = earlier.fields.includes(f.key);
              return (
                <label key={f.key} className="yes">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={on ? earlier.fields.length === 1 : earlier.fields.length >= 6}
                    onChange={() =>
                      put({
                        earlier: {
                          ...earlier,
                          fields: on
                            ? earlier.fields.filter((key) => key !== f.key)
                            : [...earlier.fields, f.key],
                        },
                      })
                    }
                  />
                  <span>{f.label}</span>
                </label>
              );
            })}
          </fieldset>
        </>
      )}
    </>
  );
}

const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

function Logo({ logo, onChange }: { logo: string | null; onChange(id: string | null): void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = useSend();
  const take = async (file: File) => {
    setBusy(true);
    try {
      const png = await asLogo(file).catch(() => {
        throw new ApiError('not_a_picture', 422);
      });
      onChange((await send(png)).id);
    } catch (error) {
      tell(error as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fd">
      <span>{t('paper_logo')}</span>
      <div className="row">
        <Button icon="image" busy={busy} onClick={() => picker.current!.click()}>
          {t(logo ? 'paper_logo_change' : 'paper_logo_choose')}
        </Button>
        {logo && (
          <Button kind="gh" onClick={() => onChange(null)}>
            {t('remove')}
          </Button>
        )}
      </div>
      <input
        ref={picker}
        type="file"
        hidden
        accept="image/*"
        aria-label={t('paper_logo')}
        onChange={(e) => {
          const [file] = e.target.files ?? [];
          e.target.value = '';
          if (file) void take(file);
        }}
      />
    </div>
  );
}
