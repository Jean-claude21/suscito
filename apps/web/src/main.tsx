import { describeErrors, Toaster } from '@kete/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError, client } from './shared/api.ts';
import { has, t, useLocale } from './i18n/index.ts';
import { router } from './routes.tsx';
import './styles/index.css';

describeErrors((error) => {
  const key = `error_${error instanceof ApiError ? error.code : 'internal'}`;
  const details = error instanceof ApiError ? error.details : {};
  const { rule, field, records } = details as {
    rule?: string;
    field?: string;
    records?: { title: string }[];
  };
  // A rule is said in the words of who wrote it.
  if (key === 'error_rule_broken' && rule) return rule;
  // Taken by one that they do not see: said without naming it.
  if (key === 'error_not_unique' && !records?.length)
    return t('error_taken', { field: field ?? '' });
  const list = records?.map((r) => r.title).join(', ') ?? '';
  // What was refused may name what stands in the way.
  const told = Object.fromEntries(
    Object.entries(details).filter(
      (e): e is [string, string | number] => typeof e[1] === 'string' || typeof e[1] === 'number',
    ),
  );
  return t(has(key) ? key : 'error_internal', { ...told, field: field ?? '', list });
});

/** Another language draws everything again: no text is left behind. */
function App() {
  const locale = useLocale();
  return (
    <div key={locale} className="root">
      <RouterProvider router={router} />
      <Toaster />
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
