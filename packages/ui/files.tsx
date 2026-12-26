import { type ReactNode, useEffect, useState } from 'react';
import { size } from './format.ts';
import { Icon, type IconName } from './icons.tsx';
import { Dialog, IconButton, Loading } from './kit.tsx';
import { Markdown } from './markdown.tsx';
import { t, type UiKey } from './texts.ts';

/** A file to show. `url` gives it as it is; with `download`, it is taken away. */
export interface FileCard {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
  download: string;
}

type Shape = 'image' | 'text' | 'markdown' | 'table' | 'audio' | 'video' | 'pdf' | 'other';
function look({ type }: { type: string }): { shape: Shape; icon: IconName; kind: UiKey } {
  if (type.startsWith('image/')) return { shape: 'image', icon: 'image', kind: 'kind_image' };
  if (type.startsWith('audio/')) return { shape: 'audio', icon: 'sound', kind: 'kind_audio' };
  if (type.startsWith('video/')) return { shape: 'video', icon: 'film', kind: 'kind_video' };
  if (type === 'application/pdf') return { shape: 'pdf', icon: 'file', kind: 'kind_pdf' };
  if (type === 'text/csv') return { shape: 'table', icon: 'table', kind: 'kind_table' };
  if (type === 'text/markdown') return { shape: 'markdown', icon: 'file', kind: 'kind_text' };
  if (/^text\/|json$/.test(type)) return { shape: 'text', icon: 'file', kind: 'kind_text' };
  const kind: UiKey = type.includes('wordprocessing')
    ? 'kind_word'
    : type.includes('spreadsheet')
      ? 'kind_sheet'
      : type.includes('presentation')
        ? 'kind_slides'
        : 'kind_file';
  return { shape: 'other', icon: kind === 'kind_sheet' ? 'table' : 'file', kind };
}
export const isPicture = (f: { type: string }) => look(f).shape === 'image';

/** What a file is and weighs, in a few words. */
export const fileKind = (f: { type: string; size: number }) =>
  `${t(look(f).kind)}, ${size(f.size)}`;
export const FileIcon = ({ file, size: px = 16 }: { file: { type: string }; size?: number }) => (
  <Icon name={look(file).icon} size={px} />
);

/** Files side by side: pictures are seen, the others are named. One opens over the page. */
export function FileRow({
  files,
  act,
}: {
  files: FileCard[];
  /** What can be done with each, besides opening it. */
  act?: (file: FileCard) => ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const pictures = files.filter(isPicture);
  const others = files.filter((f) => !isPicture(f));
  const shown = files.find((f) => f.id === open);
  return (
    <>
      {pictures.length > 0 && (
        <div className={`pics ${pictures.length === 1 ? 'one' : ''}`}>
          {pictures.map((f) => (
            <span key={f.id} className="pic">
              <button
                type="button"
                aria-label={t('file_open', { name: f.name })}
                onClick={() => setOpen(f.id)}
              >
                <img src={f.url} alt={f.name} loading="lazy" decoding="async" />
              </button>
              {act?.(f)}
            </span>
          ))}
        </div>
      )}
      {others.map((f) => (
        <span key={f.id} className="fcard">
          <button
            type="button"
            aria-label={t('file_open', { name: f.name })}
            onClick={() => setOpen(f.id)}
          >
            <span className="fi">
              <FileIcon file={f} size={18} />
            </span>
            <span>
              <b>{f.name}</b>
              <i>{fileKind(f)}</i>
            </span>
          </button>
          {act?.(f)}
        </span>
      ))}
      {shown && (
        <FileView file={shown} among={pictures} onChange={setOpen} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

/** Files seen together: pictures by themselves, the others by what they are. */
export function FileTiles({
  files,
  first = 6,
  large,
  note,
  act,
  more,
}: {
  files: FileCard[];
  /** How many are shown before one asks for all. */
  first?: number;
  large?: boolean;
  /** Said under the name, in place of what it is. */
  note?: (file: FileCard) => string | undefined;
  act?: (file: FileCard) => ReactNode;
  /** What can be done with one that is open. */
  more?: (file: FileCard) => ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, showAll] = useState(false);
  const shown = files.find((f) => f.id === open);
  return (
    <>
      <div className={`tiles ${large ? 'large' : ''}`}>
        {(all ? files : files.slice(0, first)).map((f) => (
          <div key={f.id} className="tile">
            <button
              type="button"
              aria-label={t('file_open', { name: f.name })}
              title={f.name}
              onClick={() => setOpen(f.id)}
            >
              <span className="see">
                {isPicture(f) ? (
                  <img src={f.url} alt="" loading="lazy" decoding="async" />
                ) : (
                  <FileIcon file={f} size={22} />
                )}
              </span>
              <b>{f.name}</b>
              <i>{note?.(f) ?? fileKind(f)}</i>
            </button>
            {act?.(f)}
          </div>
        ))}
      </div>
      {files.length > first && !all && (
        <button type="button" className="lnk" onClick={() => showAll(true)}>
          {t('see_all', { n: files.length })}
        </button>
      )}
      {shown && (
        <FileView
          file={shown}
          among={files.filter(isPicture)}
          more={more?.(shown)}
          onChange={setOpen}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function FileView({
  file,
  among,
  more,
  onChange,
  onClose,
}: {
  file: FileCard;
  among: FileCard[];
  more?: ReactNode;
  onChange(id: string): void;
  onClose(): void;
}) {
  const at = among.findIndex((f) => f.id === file.id);
  const go = (by: number) => {
    const next = at < 0 ? undefined : among[at + by];
    if (next) onChange(next.id);
  };
  const { shape } = look(file);
  return (
    <Dialog title={file.name} onClose={onClose} wide>
      <div
        className="fview"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') go(1);
          if (e.key === 'ArrowLeft') go(-1);
        }}
      >
        <FileBody key={file.id} file={file} />
        <div className="row">
          <span className="tx">{fileKind(file)}</span>
          {at >= 0 && among.length > 1 && (
            <span className="row">
              <IconButton
                icon="left"
                name={t('picture_before')}
                disabled={at === 0}
                onClick={() => go(-1)}
              />
              <span className="tx num">
                {at + 1} / {among.length}
              </span>
              <IconButton
                icon="right"
                name={t('picture_next')}
                disabled={at === among.length - 1}
                onClick={() => go(1)}
              />
            </span>
          )}
          <span className="end" />
          {more}
          {shape !== 'other' && (
            <a className="btn gh" href={file.url} target="_blank" rel="noopener noreferrer">
              <Icon name="out" size={15} />
              <span>{t('file_new_tab')}</span>
            </a>
          )}
          <a className="btn" href={file.download} download>
            <Icon name="save" size={15} />
            <span>{t('file_download')}</span>
          </a>
        </div>
      </div>
    </Dialog>
  );
}

/** What a file holds, when it can be shown here. */
export function FileBody({ file }: { file: FileCard }) {
  const { shape } = look(file);
  switch (shape) {
    case 'image':
      return <img className="fbig" src={file.url} alt={file.name} />;
    case 'audio':
      return <audio src={file.url} controls />;
    case 'video':
      return <video className="fbig" src={file.url} controls />;
    case 'text':
    case 'markdown':
    case 'table':
      return <Words file={file} shape={shape} />;
    default:
      return <p className="tx">{t(shape === 'pdf' ? 'file_in_tab' : 'file_unread')}</p>;
  }
}

const LONG = 200_000;
function Words({ file, shape }: { file: FileCard; shape: 'text' | 'markdown' | 'table' }) {
  const [text, setText] = useState<string | null>();
  useEffect(() => {
    const leaving = new AbortController();
    fetch(file.url, { signal: leaving.signal })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then(setText, () => leaving.signal.aborted || setText(null));
    return () => leaving.abort();
  }, [file.url]);
  if (text === undefined) return <Loading />;
  if (text === null) return <p className="bad">{t('went_wrong')}</p>;
  const some = text.slice(0, LONG);
  return (
    <div className="fwords" tabIndex={0}>
      {shape === 'markdown' ? (
        <Markdown text={some} />
      ) : shape === 'table' ? (
        <Rows text={some} />
      ) : (
        <pre>{some}</pre>
      )}
      {text.length > LONG && <p className="tx">{t('file_long')}</p>}
    </div>
  );
}

/** Reads a CSV: commas or semicolons, quotes around what holds them. */
export function rowsOf(text: string): string[][] {
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined);
  const by = first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === by || c === '\n') {
      rows.at(-1)!.push(cell);
      cell = '';
      if (c === '\n') rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some(Boolean));
}
function Rows({ text }: { text: string }) {
  const [head = [], ...rows] = rowsOf(text.replace(/^\ufeff/, ''));
  return (
    <div className="md-table">
      <table>
        <thead>
          <tr>
            {head.map((c, i) => (
              <th key={i}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 500).map((r, i) => (
            <tr key={i}>
              {head.map((_, n) => (
                <td key={n}>{r[n]}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
