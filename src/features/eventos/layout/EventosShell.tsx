import { Link, Outlet, useLocation } from 'react-router-dom'
import { BarChart3, CalendarDays, Home, Table, type LucideIcon } from 'lucide-react'
import { Logo } from '../../../components/ui/Logo'
import { UserMenu } from '../../../components/layout/Sidebar'

interface EventosNavItem {
  label: string
  to: string
  icon: LucideIcon
  active: (pathname: string) => boolean
}

/** Navegação do módulo Eventos (separada da navegação do precificador). */
const NAV: EventosNavItem[] = [
  { label: 'Home', to: '/hub', icon: Home, active: (p) => p === '/hub' },
  {
    label: 'Eventos',
    to: '/eventos',
    icon: CalendarDays,
    active: (p) =>
      p.startsWith('/eventos') && !p.startsWith('/eventos/tabela') && !p.startsWith('/eventos/graficos'),
  },
  { label: 'Tabela', to: '/eventos/tabela', icon: Table, active: (p) => p.startsWith('/eventos/tabela') },
  {
    label: 'Gráficos',
    to: '/eventos/graficos',
    icon: BarChart3,
    active: (p) => p.startsWith('/eventos/graficos'),
  },
]

/**
 * Layout do módulo Eventos (rotas /eventos*).
 * Desktop: sidebar fixa w-64 + main com scroll.
 * Mobile: topbar fina + bottom nav, main com pb-24.
 */
export function EventosShell() {
  const { pathname } = useLocation()

  return (
    <div className="flex h-screen overflow-hidden bg-amber-50">
      <aside className="hidden lg:flex w-64 bg-white border-r border-rose-200 flex-col flex-shrink-0">
        <div className="p-5 border-b border-rose-200 flex items-center gap-3">
          <Link to="/hub" className="flex items-center gap-3 min-w-0">
            <Logo size="sm" letter="E" />
            <span className="font-bold text-gray-900 truncate">Eventos</span>
          </Link>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon
            const active = item.active(pathname)
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`w-full text-left px-4 py-3 rounded-xl flex items-center gap-3 transition ${
                  active ? 'bg-rose-100 text-rose-700 font-medium' : 'text-gray-700 hover:bg-amber-100'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>
        <div className="p-4 border-t border-rose-200">
          <UserMenu />
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 bg-white border-b border-rose-200 flex items-center gap-2 px-4 sticky top-0 z-40">
          <Link to="/hub">
            <Logo size="xs" letter="E" />
          </Link>
          <span className="font-bold text-gray-900 truncate flex-1">Eventos</span>
          <UserMenu />
        </header>
        <main className="flex-1 overflow-y-auto p-4 pb-24 lg:p-8 lg:pb-8 bg-amber-50">
          <Outlet />
        </main>
      </div>

      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 h-16 bg-white border-t border-rose-200 z-40 grid"
        style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }}
      >
        {NAV.map((item) => {
          const Icon = item.icon
          const active = item.active(pathname)
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center gap-0.5 transition ${
                active ? 'text-rose-600' : 'text-gray-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-tight">{item.label}</span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
