import { expect, it } from 'vitest';
import { ownClasses } from './check-rules.mjs';

it('finds the classes a style sheet defines, not those it only adapts or mentions', () => {
  const css = `/* .no { } */ .one, .two { a: b } .one .three { a: b } .x:not(.four, .five) { a: b }
    @media (max-width: 1px) { .six { a: b } .seven, .eight { a: b } } .nine { a: b }`;
  expect(ownClasses(css)).toEqual(['one', 'two', 'nine']);
});
