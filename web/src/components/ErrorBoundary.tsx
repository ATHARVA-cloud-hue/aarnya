import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';

interface Props {
  children: ReactNode;
  /** Shown in the fallback so an operator can say which panel failed. */
  label: string;
  /** Compact fallback for a single panel rather than a whole route. */
  compact?: boolean;
}

interface State {
  error: Error | null;
}

/**
 * Error boundary, one per route and one per significant panel.
 *
 * Build brief section 11: "one broken panel must never white-screen the app".
 * The fallback names the failing panel and keeps the rest of the screen
 * usable, which is the behaviour a Range Forest Officer needs -- a dead tile
 * is survivable, a blank console is not.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept to console only: there is no telemetry endpoint in a system that
    // has not been granted one.
    console.error(`[Aarnya] ${this.props.label} failed`, error, info);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.compact) {
      return (
        <div className="flex h-full min-h-[90px] flex-col justify-center gap-1 border border-tier-red/35 bg-tier-red/[0.06] p-3">
          <div className="flex items-center gap-1.5 text-tier-red">
            <AlertTriangle size={13} aria-hidden />
            <span className="text-2xs font-semibold uppercase tracking-wider">
              {this.props.label} unavailable
            </span>
          </div>
          <p className="text-xs leading-snug text-muted">
            This panel failed to render. The rest of the screen is unaffected.
          </p>
          <button
            type="button"
            onClick={this.reset}
            className="mt-0.5 self-start border border-line px-2 py-0.5 text-2xs uppercase tracking-wider text-muted hover:border-line-2 hover:text-text"
          >
            Retry
          </button>
        </div>
      );
    }

    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="max-w-xl border border-tier-red/35 bg-tier-red/[0.06] p-5">
          <div className="flex items-center gap-2 text-tier-red">
            <AlertTriangle size={16} aria-hidden />
            <h2 className="text-md font-semibold">
              {this.props.label} could not be displayed
            </h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Aarnya caught the failure before it could take down the console.
            Other screens remain available from the navigation.
          </p>
          <pre className="num mt-3 max-h-40 overflow-auto border border-line bg-bg p-2 text-xs leading-relaxed text-dim">
            {error.message}
          </pre>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={this.reset}
              className="border border-line-2 px-2.5 py-1 text-xs uppercase tracking-wider text-text hover:bg-panel-2"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="border border-line px-2.5 py-1 text-xs uppercase tracking-wider text-muted hover:text-text"
            >
              Reload console
            </button>
          </div>
        </div>
      </div>
    );
  }
}
