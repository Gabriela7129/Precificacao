import { useNavigate } from 'react-router-dom'
import { history, overdue } from '../features/backup/history'
import { CalendarDays, ShieldCheck, Tag } from 'lucide-react'
import { Logo } from '../components/ui/Logo'
import { UserMenu } from '../components/layout/Sidebar'

/** /hub — Hub Laeti: seletor de aplicativos após o login. */
export function HubPage() {
  const navigate = useNavigate()

  return (
    <div className="min-h-screen bg-amber-50 flex items-center justify-center p-6">
      <div className="w-full max-w-2xl">
        <div className="text-center mb-10">
          <div className="flex justify-center mb-4">
            <Logo size="lg" letter="L" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">Hub Laeti</h1>
          <p className="text-gray-500 mt-1">Escolha um aplicativo</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <button
            type="button"
            onClick={() => navigate('/produtos')}
            className="bg-white p-8 rounded-3xl border border-rose-200 shadow-sm hover:shadow-md transition text-left"
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-500 flex items-center justify-center mb-4">
              <Tag className="w-6 h-6" />
            </div>
            <h2 className="font-semibold text-lg text-gray-900">Precificador</h2>
            <p className="text-sm text-gray-500 mt-1">Cálculo de custos para artesanato</p>
          </button>

          <button
            type="button"
            onClick={() => navigate('/eventos')}
            className="bg-white p-8 rounded-3xl border border-rose-200 shadow-sm hover:shadow-md transition text-left"
          >
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mb-4">
              <CalendarDays className="w-6 h-6" />
            </div>
            <h2 className="font-semibold text-lg text-gray-900">Eventos</h2>
            <p className="text-sm text-gray-500 mt-1">Gastos e ganhos dos seus eventos</p>
          </button>
        </div>

        <button type="button" onClick={() => navigate('/backup')}
          className="mt-6 w-full flex items-center gap-4 text-left bg-white p-5 rounded-3xl border border-rose-200 shadow-sm hover:shadow-md transition">
          <ShieldCheck className="shrink-0 text-rose-500" />
          <span>
            <span className="block font-semibold text-gray-900">Segurança e Backup</span>
            {overdue(history()) ? (
              <span className="block text-sm text-amber-800">Backup semanal pendente: nenhuma cópia dos últimos 7 dias conferida neste dispositivo.</span>
            ) : <span className="block text-sm text-gray-500">Cópia recente conferida neste dispositivo.</span>}
          </span>
        </button>

        <div className="mt-10 max-w-xs mx-auto bg-white rounded-2xl border border-rose-200 p-3">
          <UserMenu />
        </div>
      </div>
    </div>
  )
}
