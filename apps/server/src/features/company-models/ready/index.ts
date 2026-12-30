import { KeteError } from '@kete/core';
import { type CompanyModel, type CompanyModelInput, readModel } from '../shape.ts';
import type { Locale } from './kit.ts';
import { craft } from './craft/index.ts';
import { meals } from './meals/index.ts';
import { solo } from './solo/index.ts';

/** Written like any other would be, in both languages, and checked like one that comes from outside. */
const READY: Record<string, (locale: Locale) => CompanyModelInput> = { solo, craft, meals };
const read = new Map<string, CompanyModel>();

export function readyModel(key: string, locale: Locale): CompanyModel {
  if (!Object.hasOwn(READY, key)) throw new KeteError('not_found', 404);
  const at = `${key} ${locale}`;
  const known = read.get(at);
  if (known) return known;
  const { apps, ...model } = READY[key]!(locale);
  // An application it alone has is known by both names: it is found again the second time.
  const model_ = readModel({
    ...model,
    apps: apps.map((a) => ({ ...a, file: { from: `${key}-${a.key}`, ...a.file } })),
  });
  read.set(at, model_);
  return model_;
}
export const readyModels = (locale: Locale) =>
  Object.keys(READY).map((key) => {
    const { name, about, icon } = readyModel(key, locale);
    return { key, name, about, icon };
  });
