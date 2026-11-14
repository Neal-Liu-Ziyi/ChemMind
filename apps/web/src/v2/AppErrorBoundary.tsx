import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ChemMind V2 failed to render", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <main className="fatal-error" role="alert">
        <span className="fatal-error-icon"><TriangleAlert size={22} /></span>
        <div>
          <span className="page-kicker">Interface recovery</span>
          <h1>This workspace could not be displayed</h1>
          <p>The research records remain unchanged. Reload the current page to reconnect to the latest interface.</p>
          <div className="fatal-error-actions">
            <button className="button button-primary" type="button" onClick={() => window.location.reload()}>
              <RotateCcw size={16} /> Reload Page
            </button>
            <a className="button button-secondary" href={`/v2/${window.location.search}`}>Command Center</a>
          </div>
        </div>
      </main>
    );
  }
}
