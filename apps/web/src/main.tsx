import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { client } from './api.ts';
import { useLocale } from './i18n/index.ts';
import { router } from './routes.tsx';
import { Toaster } from './ui/toast.tsx';
import './styles/app.css';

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
