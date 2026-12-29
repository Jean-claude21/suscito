import type { Field } from '@kete/base';
import { useQuery } from '@tanstack/react-query';
import { call, useCompany } from '../../shared/api.ts';

export interface AskedField {
  key: string;
  label: string;
  help: string;
  required: boolean;
}
export interface FormText {
  title: string;
  intro: string;
  fields: AskedField[];
  thanks: string;
  purpose: string;
  contact: string;
}
/** A form as whoever sets it sees it. */
export interface FormState {
  form: FormText;
  kept: boolean;
  open: boolean;
  url: string | null;
  received: number;
  last: string | null;
  offered: (AskedField & { kind: Field['kind'] })[];
  lacks: string[];
}
export interface OpenForm {
  app: string;
  page: string;
  name: string;
  from: string;
  url: string;
  received: number;
  last: string | null;
}
/** The same one as whoever has the link reads it. */
export interface GivenForm {
  name: string;
  logo: string | null;
  title: string;
  intro: string;
  fields: Field[];
  purpose: string;
  contact: string;
  ticket: string;
}

export const formAt = (app: string, page: string) => `/apps/${app}/pages/${page}/form`;
export function useForm(app: string, page: string) {
  const { id, path } = useCompany();
  return useQuery({
    queryKey: [id, 'form', page],
    queryFn: () => call<FormState>('GET', path + formAt(app, page)),
  });
}
export function useOpenForms() {
  const { id, path } = useCompany();
  return useQuery({
    queryKey: [id, 'form'],
    queryFn: () => call<OpenForm[]>('GET', `${path}/forms`),
  });
}
