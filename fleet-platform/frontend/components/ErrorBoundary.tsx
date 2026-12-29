"use client";

import Link from "next/link";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Activity, LifeBuoy, RefreshCw } from "lucide-react";

interface FriendlyErrorProps {
  onReset?: () => void;
}

export function FriendlyError({ onReset }: FriendlyErrorProps) {
  const handleRefresh = () => {
    if (onReset) onReset();
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  return (
    <div
      role="alert"
      className="flex min-h-[380px] w-full items-center justify-center p-6"
    >
      <div className="fp-card flex w-full max-w-md flex-col items-center gap-4 p-8 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white shadow-sm">
          <Activity className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[#2563EB] dark:text-sky-400">
            FleetPulse
          </div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Something went wrong
          </h2>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            This view hit an unexpected issue. Your navigation and other pages are still working — refresh to try again or reach out to support.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16335F] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </button>
          <Link
            href="/help"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200 dark:hover:bg-[#162C4D]"
          >
            <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
            Contact Support
          </Link>
        </div>
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log silently for local debugging without exposing raw stack traces in the UI
    if (process.env.NODE_ENV !== "production") {
      console.error("[FleetPulse ErrorBoundary]", error.message, info.componentStack);
    }
  }

  private reset = () => {
    this.setState({ hasError: false });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return this.props.fallback ?? <FriendlyError onReset={this.reset} />;
    }
    return this.props.children;
  }
}
