import { Marked, type Token, type Tokens } from 'marked';
import { createContext, Fragment, type ReactNode, useContext, useMemo } from 'react';
import { CopyButton } from './kit.tsx';
import { named } from './links.tsx';

const reader = new Marked({
  tokenizer: {
    // A line set back is a line set back, and one above dashes is no title: people write that way.
    code: () => undefined,
    lheading: () => undefined,
    // « ~20 min, ~30 € »: one wave means about, two strike out.
    del: (from) => (from.startsWith('~~') ? false : undefined),
  },
});
const SAFE = /^(https?:\/\/|mailto:)/i;
const plain = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** Those called with `@`, in what is being drawn. */
const Names = createContext<string[]>([]);
const Words = ({ text }: { text: string }) => <>{named(text, useContext(Names))}</>;

/** The words of a line. A tag is words too, and a picture is only its name: nothing is fetched. */
function inline(tokens: Token[] | undefined): ReactNode[] {
  return (tokens ?? []).map((t, i) => {
    switch (t.type) {
      case 'strong':
        return <strong key={i}>{inline(t.tokens)}</strong>;
      case 'em':
        return <em key={i}>{inline(t.tokens)}</em>;
      case 'del':
        return <del key={i}>{inline(t.tokens)}</del>;
      case 'codespan':
        return <code key={i}>{plain((t as Tokens.Codespan).text)}</code>;
      case 'br':
        return <br key={i} />;
      case 'link': {
        const { href, tokens: inside } = t as Tokens.Link;
        return SAFE.test(href) ? (
          <a key={i} className="lnk" href={href} target="_blank" rel="noopener noreferrer">
            {inline(inside)}
          </a>
        ) : (
          <Fragment key={i}>{inline(inside)}</Fragment>
        );
      }
      case 'image':
        return <Fragment key={i}>{(t as Tokens.Image).text}</Fragment>;
      default:
        if ('tokens' in t && t.tokens) return <Fragment key={i}>{inline(t.tokens)}</Fragment>;
        if (/^<br\s*\/?>$/i.test(t.raw.trim())) return <br key={i} />;
        return <Words key={i} text={plain('text' in t ? String(t.text) : t.raw)} />;
    }
  });
}

const NOBODY: string[] = [];
const NUMBER = /^[-+−]?[\d\s.,]+\s?(%|\p{Sc}|\p{L}{1,3})?$/u;

function block(t: Token, i: number): ReactNode {
  switch (t.type) {
    case 'space':
    case 'def':
      return null;
    case 'heading': {
      // The page has its own titles above: these come under them.
      const Tag = `h${Math.min((t as Tokens.Heading).depth + 2, 6)}` as 'h3';
      return <Tag key={i}>{inline(t.tokens)}</Tag>;
    }
    case 'hr':
      return <hr key={i} />;
    case 'code': {
      const { text } = t as Tokens.Code;
      return (
        <div key={i} className="md-code">
          <pre tabIndex={0}>
            <code>{text}</code>
          </pre>
          <CopyButton text={text} />
        </div>
      );
    }
    case 'blockquote':
      return <blockquote key={i}>{t.tokens?.map(block)}</blockquote>;
    case 'list': {
      const list = t as Tokens.List;
      const items = list.items.map((item, n) => (
        <li key={n} className={item.task ? 'tick' : undefined}>
          {item.task && <input type="checkbox" checked={!!item.checked} readOnly disabled />}
          {item.tokens
            .filter((x) => x.type !== 'checkbox')
            .map((x, k) =>
              x.type === 'text' ? (
                <Fragment key={k}>{inline((x as Tokens.Text).tokens ?? [x])}</Fragment>
              ) : (
                block(x, k)
              ),
            )}
        </li>
      ));
      return list.ordered ? (
        <ol key={i} start={Number(list.start) || 1}>
          {items}
        </ol>
      ) : (
        <ul key={i}>{items}</ul>
      );
    }
    case 'table': {
      const { header, rows, align } = t as Tokens.Table;
      // Numbers line up on the right, said or not.
      const right = header.map(
        (_, c) =>
          align[c] === 'right' ||
          (!align[c] &&
            rows.some((r) => r[c]?.text.trim()) &&
            rows.every((r) => !r[c]?.text.trim() || NUMBER.test(r[c].text.trim()))),
      );
      return (
        <div key={i} className="md-table" tabIndex={0}>
          <table>
            <thead>
              <tr>
                {header.map((c, n) => (
                  <th key={n} className={right[n] ? 'r' : undefined}>
                    {inline(c.tokens)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {row.map((c, n) => (
                    <td key={n} className={right[n] ? 'r' : undefined}>
                      {inline(c.tokens)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    default:
      return <p key={i}>{inline('tokens' in t && t.tokens ? t.tokens : [t])}</p>;
  }
}

/** What it says, its form aside: where there is only room for a line. */
export function bare(text: string): string {
  const say = (tokens: Token[]): string =>
    tokens
      .map((t) => {
        const {
          tokens: inside,
          items,
          header,
          rows,
        } = t as Partial<Pick<Tokens.List, 'items'> & Pick<Tokens.Table, 'header' | 'rows'>> & {
          tokens?: Token[];
        };
        if (items) return items.map((i) => say(i.tokens)).join(', ');
        if (header)
          return [header, ...(rows ?? [])]
            .flat()
            .map((c) => c.text)
            .filter(Boolean)
            .join(', ');
        if (inside) return say(inside);
        return t.type === 'space' || t.type === 'checkbox'
          ? '\n'
          : plain('text' in t ? String(t.text) : '');
      })
      .join(tokens.some((t) => ['paragraph', 'heading', 'list'].includes(t.type)) ? '\n' : '');
  // Titles say where one is: with something under them, they are left out.
  const all = reader.lexer(text);
  const under = all.filter((t) => !['heading', 'space', 'hr'].includes(t.type));
  return say(under.length ? under : all)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' ');
}

/** Markdown, drawn as elements and never as HTML: nothing written in it can run or call. */
export function Markdown({
  text,
  names = NOBODY,
  hand,
}: {
  text: string;
  /** Those one may call: where they are, their names stand out. */
  names?: string[];
  /** Written by hand: a new line is a new line. */
  hand?: boolean;
}) {
  const drawn = useMemo(() => reader.lexer(text).map(block), [text]);
  return (
    <Names value={names}>
      <div className={hand ? 'md hand' : 'md'}>{drawn}</div>
    </Names>
  );
}
