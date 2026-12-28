import { defineLanguageFacet, Language, LanguageSupport } from '@codemirror/language';
import { GFM, parser } from '@lezer/markdown';

// Markdown alone: the languages one may write inside a piece of code would weigh more than all the rest.
const data = defineLanguageFacet({ commentTokens: { block: { open: '<!--', close: '-->' } } });
export const markdown = new LanguageSupport(
  new Language(data, parser.configure([GFM, { remove: ['SetextHeading', 'IndentedCode'] }])),
);
