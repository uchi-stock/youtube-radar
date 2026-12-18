import { Component, type ErrorInfo, type ReactNode } from "react";

// frontendで捕捉した例外をbackendへ報告し、CloudWatch Logsに残す（issue #198）。
// 報告先が未設定・送信失敗の場合は黙って諦め、画面のフォールバック表示を優先する。
function reportClientError(error: Error, componentStack?: string | null): void {
  const apiBaseUrl = import.meta.env.VITE_TRANSCRIPT_API_BASE_URL as string | undefined;
  if (!apiBaseUrl) return;
  const body = JSON.stringify({
    message: error.message,
    stack: error.stack,
    componentStack: componentStack ?? undefined,
    path: window.location.pathname,
  });
  fetch(`${apiBaseUrl.replace(/\/$/, "")}/client-errors`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportClientError(error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="container py-5">
          <h1 className="h4">エラーが発生しました</h1>
          <p>画面の表示中に問題が発生しました。再読み込みしてお試しください。</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            再読み込み
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}
