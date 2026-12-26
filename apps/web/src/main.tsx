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
  return t(has(key) ? key : 'error_internal');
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
