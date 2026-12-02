import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Eye } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ROUTES } from '@/routes';
import { useMeta } from '@/lib/queries';
import { timestamp } from '@/lib/format';
import { ErrorBoundary } from './ErrorBoundary';

/**
 * Application shell: a fixed top bar with the route nav, and the active route
 * below it. The whole viewport is used -- there is no page scroll, because
 * each screen fits its own height (build brief section 7).
 */
export function Shell() {
  const location = useLocation();
  const { data: meta } = useMeta();
  const active = ROUTES.find((r) => r.path === location.pathname);

  return (
    <div className="flex h-screen min-h-0 w-full flex-col overflow-hidden bg-bg">
      <header className="flex h-[42px] shrink-0 items-center gap-3 border-b border-line bg-bg-2 px-3">
        <div className="flex shrink-0 items-center gap-2">
          <Eye size={15} className="text-forest" aria-hidden />
          <div className="flex items-baseline gap-1.5">
            <span className="text-md font-bold tracking-[0.14em] text-text">
              Aarnya
            </span>
            <span className="hidden text-2xs uppercase tracking-wider text-dim lg:inline">
              Ecological Intelligence
            </span>
          </div>
        </div>

        <div className="h-4 w-px shrink-0 bg-line" aria-hidden />

        <nav
          className="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden"
          aria-label="Screens"
        >
          {ROUTES.map((route) => (
            <NavLink
              key={route.path}
              to={route.path}
              title={route.purpose}
              className={({ isActive }) =>
                cn(
                  'flex shrink-0 items-center gap-1.5 border px-2 py-1 text-2xs uppercase tracking-[0.07em] transition-colors',
                  isActive
                    ? 'border-forest/50 bg-forest/10 text-forest'
                    : 'border-transparent text-muted hover:border-line hover:text-text',
                )
              }
            >
              <route.icon size={11} aria-hidden />
              <span>{route.short}</span>
            </NavLink>
          ))}
        </nav>

        <div className="hidden shrink-0 items-center gap-3 text-2xs text-dim xl:flex">
          <span>
            Maharashtra Forest Department · SGNP
          </span>
          <div className="h-4 w-px bg-line" aria-hidden />
          <span className="num" title="Timestamp of the last pipeline run">
            {meta ? timestamp(meta.generated_at) : '—'}
          </span>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">
        {/* One boundary per route: a broken screen never takes down the nav. */}
        <ErrorBoundary
          key={location.pathname}
          label={active?.label ?? 'This screen'}
        >
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
}
