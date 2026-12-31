// The words of an e-mail written as a page. It comes from anyone: nothing in it may hold the server.
import { convert } from 'html-to-text';

const LONG = 500_000;
/** No real message goes this deep, however many times it was forwarded. */
const DEEP = 400;
const ALONE = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'area', 'base', 'wbr']);

/** Goes once through the marks, whatever is written: how deep they go, and what stands between them. */
function plainly(html: string): { deep: number; words: string } {
  const words: string[] = [];
  let [depth, deep, at] = [0, 0, 0];
  let hidden = '';
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (!hidden) words.push(html.slice(at, open < 0 ? undefined : open));
    const close = open < 0 ? -1 : html.indexOf('>', open);
    if (close < 0) break;
    const [, end, name = ''] = /^<(\/?)([a-z0-9]*)/i.exec(html.slice(open, open + 20)) ?? [];
    const tag = name.toLowerCase();
    if (end) {
      depth = Math.max(0, depth - 1);
      if (tag === hidden) hidden = '';
    } else if (tag && !ALONE.has(tag) && html[close - 1] !== '/') {
      deep = Math.max(deep, ++depth);
      if (!hidden && (tag === 'style' || tag === 'script')) hidden = tag;
    }
    words.push(' ');
    at = close + 1;
  }
  return { deep, words: words.join('').replace(/[ \t]+/g, ' ') };
}

export function wordsOf(page: string): string {
  const html = page.slice(0, LONG);
  const { deep, words } = plainly(html);
  // Its shape is lost, not what it says.
  if (deep > DEEP) return words;
  return convert(html, {
    wordwrap: false,
    limits: { maxInputLength: LONG },
    selectors: [
      { selector: 'img', format: 'skip' },
      { selector: 'a', options: { hideLinkHrefIfSameAsText: true, noAnchorUrl: true } },
    ],
  });
}
