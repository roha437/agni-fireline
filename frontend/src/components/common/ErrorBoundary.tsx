import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error): void {
    console.error('AGNI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A1F44] text-[#EAF6FF] flex items-center justify-center p-6">
          <div className="gb-panel max-w-md w-full rounded-xl p-6 text-center space-y-4">
            <AlertTriangle className="w-9 h-9 text-[#FF923F] mx-auto" />
            <h1 className="text-lg font-semibold">Simulation View Interrupted</h1>
            <p className="text-sm text-[#B9DEFF]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="gb-btn-primary px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Restore View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
