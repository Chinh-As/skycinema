import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { router } from './router';
import { SkyModeProvider } from './theme/sky-mode-provider';
import { ToastProvider } from './components/ui/toast';
import { ErrorBoundary } from './components/ui/error-boundary';
import { Skeleton, SkeletonGroup } from './components/ui/skeleton';
import { ApiError } from './lib/api';
import { PreviewSessionProvider } from './app/preview-session-provider';
import { AuthProvider } from './features/auth/auth-context';
import './styles.css';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry(failureCount, error) {
        if (
          error instanceof ApiError &&
          error.status >= 400 &&
          error.status < 500
        ) {
          return false;
        }
        return failureCount < 1;
      },
    },
  },
});

function BrandedShellFallback() {
  return (
    <div className="min-h-dvh bg-background p-6">
      <SkeletonGroup
        label="Đang tải giao diện SkyCinema"
        className="mx-auto max-w-5xl space-y-4"
      >
        <Skeleton className="h-14 w-full rounded-panel" />
        <Skeleton className="h-64 w-full rounded-panel" />
        <Skeleton className="h-40 w-full rounded-panel" />
      </SkeletonGroup>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <SkyModeProvider>
        <QueryClientProvider client={client}>
          <AuthProvider>
            <PreviewSessionProvider>
              <ToastProvider>
                <Suspense fallback={<BrandedShellFallback />}>
                  <RouterProvider router={router} />
                </Suspense>
              </ToastProvider>
            </PreviewSessionProvider>
          </AuthProvider>
        </QueryClientProvider>
      </SkyModeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
