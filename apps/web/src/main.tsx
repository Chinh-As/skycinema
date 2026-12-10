import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { SkyModeProvider } from './theme/sky-mode-provider';
import { ToastProvider } from './components/ui/toast';
import { PreviewSessionProvider } from './app/preview-session-provider';
import { AuthProvider } from './features/auth/auth-context';
import './styles.css';

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30000 } },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SkyModeProvider>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <PreviewSessionProvider>
            <ToastProvider>
              <Suspense fallback={<p role="status">Đang tải…</p>}>
                <RouterProvider router={router} />
              </Suspense>
            </ToastProvider>
          </PreviewSessionProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SkyModeProvider>
  </React.StrictMode>,
);
