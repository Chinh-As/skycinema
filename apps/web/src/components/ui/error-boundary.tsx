import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './button';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error:', error, info.componentStack);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-dvh items-center justify-center bg-background p-6">
          <div
            role="alert"
            className="max-w-md space-y-4 rounded-panel border border-border bg-card p-8 text-center shadow-panel"
          >
            <h1 className="font-display text-3xl font-semibold text-foreground">
              Đã xảy ra lỗi hiển thị
            </h1>
            <p className="text-sm text-muted-foreground">
              Ứng dụng gặp sự cố ngoài ý muốn. Vui lòng tải lại trang để tiếp
              tục.
            </p>
            <Button type="button" onClick={() => window.location.reload()}>
              Tải lại trang
            </Button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
