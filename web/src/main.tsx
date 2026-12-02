import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './styles.css';

/**
 * Entry point.
 *
 * A top-level error boundary wraps the router so that even a failure in the
 * shell itself renders a message rather than a white screen (build brief
 * section 11). Queries never retry forever and never refetch on focus, so
 * there are no infinite spinners.
 */

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000,
    },
  },
});

const container = document.getElementById('root');

if (!container) {
  // Nothing to mount into: say so in the document rather than failing silently.
  document.body.innerHTML =
    '<pre style="color:#273528;background:#EDE6D6;padding:16px;font:13px ui-monospace">' +
    'Aarnya could not start: #root is missing from index.html.</pre>';
} else {
  createRoot(container).render(
    <StrictMode>
      <ErrorBoundary label="Aarnya console">
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
