import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Download, FileCheck2, ShieldCheck } from 'lucide-react'
import { saveAs } from 'file-saver'
import { auth } from '../../lib/firebase'
import { BackupError, collections, inspect, maxBytes, openBackup, seal, type Collection } from './archive'
import { collect } from './reader'
import { history, overdue, remember } from './history'

const labels: Record<Collection, string> = {
  workspaces: 'Espaço de trabalho', settings: 'Configurações', marketplaces: 'Marketplaces',
  lightTools: 'Materiais leves', heavyAssets: 'Ativos pesados', supplyCategories: 'Categorias de insumos',
  supplies: 'Insumos', supplyEntries: 'Entradas', semiFinishedComponents: 'Componentes e embalagens',
  products: 'Produtos', eventos: 'Eventos', categorias: 'Categorias de eventos',
}
const card = 'rounded-3xl bg-white border border-rose-200 p-5 shadow-sm space-y-4'
const input = 'block mt-1 w-full rounded-xl border border-gray-300 p-3 font-normal focus:outline-rose-400'
const action = 'flex justify-center gap-2 items-center rounded-xl p-3 font-semibold w-full disabled:opacity-50'
const date = (time: string | number) => new Date(time).toLocaleString('pt-BR')
function filename(time: string) {
  const d = new Date(time)
  const digits = (n: number) => String(n).padStart(2, '0')
  return `Laeti_${d.getFullYear()}-${digits(d.getMonth()+1)}-${digits(d.getDate())}_${digits(d.getHours())}-${digits(d.getMinutes())}-${digits(d.getSeconds())}.laeti`
}
type Report = { checked: boolean; readTime: string; counts: Record<string, number>; warnings: string[]; saved: boolean }

export function BackupPage() {
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [report, setReport] = useState<Report>()
  const status = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (busy || error || report) status.current?.scrollIntoView({ block: 'nearest' })
  }, [busy, error, report])
  const entries = history()
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>, checked: boolean) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    const password = String(data.get('password') ?? '')
    const user = auth.currentUser
    const project = auth.app.options.projectId!
    function session() {
      if (!mounted.current || !user || user !== auth.currentUser) throw new BackupError('Entre novamente no Hub.')
      return user
    }
    setError('')
    setReport(undefined)
    setBusy(checked ? 'Conferindo o arquivo local…' : 'Lendo o Firestore e protegendo a cópia…')
    try {
      session()
      if (!globalThis.crypto?.subtle) throw new BackupError('Use um navegador atualizado com HTTPS.')
      if (!checked && password.trim().length < 12) throw new BackupError('Use pelo menos 12 caracteres na senha.')
      if (!checked && password !== data.get('confirm')) throw new BackupError('As senhas não coincidem.')
      if (!checked && !navigator.onLine) throw new BackupError('Conecte-se à internet para criar um backup.')
      const file = data.get('file')
      if (checked && (!(file instanceof File) || !file.size || file.size > maxBytes)) {
        throw new BackupError('Escolha um arquivo .laeti válido de até 64 MiB.')
      }
      form.reset()
      const snapshot = checked && file instanceof File
        ? await openBackup(new Uint8Array(await file.arrayBuffer()), password, project)
        : await collect(project, () => session().getIdToken())
      const warnings = inspect(snapshot, project)
      const { readTime, counts } = snapshot
      if (!checked) {
        const bytes = await seal(snapshot, password)
        session()
        saveAs(new Blob([bytes], { type: 'application/octet-stream' }), filename(readTime))
      }
      session()
      const saved = remember({ readTime, at: Date.now(), checked })
      setReport({ checked, readTime, counts, warnings, saved })
    } catch (e) {
      setError(e instanceof BackupError ? e.message : checked
        ? 'Não foi possível conferir. Verifique o arquivo e sua versão.'
        : 'Backup interrompido. Verifique a conexão e o login e tente novamente.')
    } finally { setBusy('') }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-sm text-gray-700 space-y-5">
      <Link to="/hub" className="inline-flex gap-2 items-center font-medium hover:text-rose-600"><ArrowLeft size={16} /> Hub Laeti</Link>
      <header className="space-y-2">
        <h1 className="flex items-center gap-3 text-2xl font-bold text-gray-900"><ShieldCheck className="text-rose-500" /> Segurança e Backup</h1>
        <p>Precificador e Eventos • Faça uma cópia manual por semana, incluindo versões arquivadas. Não inclui contas nem credenciais.</p>
        {overdue(entries) && <p className="rounded-xl bg-amber-100 p-3 text-amber-900">Backup semanal pendente. Crie e confira uma cópia recente neste dispositivo.</p>}
      </header>
      <div className="grid md:grid-cols-2 gap-5">
        <form className={card} onSubmit={e => submit(e, false)} autoComplete="off">
          <h2 className="font-semibold text-lg text-gray-900">1. Criar backup completo</h2>
          <p>Espere as edições sincronizarem. A leitura online usa a cota gratuita do Firestore. Guarde a senha separadamente: sem ela não há recuperação.</p>
          <label className="block font-medium">Senha do backup
            <input className={input} type="password" name="password" required minLength={12} placeholder="Pelo menos 12 caracteres" autoComplete="new-password" />
          </label>
          <label className="block font-medium">Confirmar senha
            <input className={input} type="password" name="confirm" required autoComplete="new-password" />
          </label>
          <button disabled={!!busy} className={`${action} bg-rose-600 text-white hover:bg-rose-700`}><Download size={18}/> Gerar e baixar .laeti</button>
          <p>Escolha uma pasta privada do OneDrive ou mova o arquivo de Downloads para lá. Aguarde a sincronização. O Hub não acessa o OneDrive.</p>
        </form>
        <form className={card} onSubmit={e => submit(e, true)} autoComplete="off">
          <h2 className="font-semibold text-lg text-gray-900">2. Conferir arquivo salvo</h2>
          <p>Selecione a cópia na pasta de destino. A conferência acontece neste navegador, sem enviar o arquivo ou alterar o banco.</p>
          <label className="block font-medium">Arquivo .laeti
            <input className={`${input} file:mr-2 file:text-rose-700`} type="file" name="file" accept=".laeti" required />
          </label>
          <label className="block font-medium">Senha do arquivo
            <input className={input} type="password" name="password" required autoComplete="off" />
          </label>
          <button disabled={!!busy} className={`${action} bg-rose-100 text-rose-800 hover:bg-rose-200`}><FileCheck2 size={18}/> Conferir backup</button>
          <p>Verifica integridade, formato, espaço de trabalho, contagens e referências conhecidas. Não compara com os dados atuais.</p>
        </form>
      </div>
      <div ref={status} role="status" aria-live="polite">
        {busy && <p>{busy}</p>}
        {error && <p className="p-3 bg-red-50 text-red-800 rounded-xl">{error}</p>}
        {report && <section className={card}>
          <h2 className="font-semibold text-base">{report.checked ? 'Arquivo conferido • íntegro e compatível (v1)' : 'Arquivo gerado • confirme o download e confira a cópia salva'}</h2>
          <p>Dados de {date(report.readTime)} • {Object.values(report.counts).reduce((a, n) => a+n, 0)} documentos</p>
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1">{collections.map(key => (
            <div key={key} className="flex justify-between border-b border-gray-100"><dt>{labels[key]}</dt><dd>{report.counts[key]}</dd></div>
          ))}</dl>
          {report.warnings.length ? <div className="bg-amber-100 rounded-xl p-3 text-amber-900">
            <strong>Vínculos para revisar: {report.warnings.length}</strong>
            <p>Alguns registros apontam para cadastros que não estão nesta cópia. Isso pode acontecer após uma exclusão. A conferência não alterou os dados.</p>
            <p className="my-2">Revise primeiro os produtos ativos antes de reavaliar preços. Preserve o histórico de entradas e versões arquivadas.</p>
            <ul className="max-h-72 overflow-auto divide-y divide-amber-300 break-words">{report.warnings.map(w => <li className="py-2" key={w}>{w}</li>)}</ul>
          </div> : <p>Sem inconsistências detectadas nas referências verificadas.</p>}
          {!report.saved && <p>Histórico local indisponível. Este registro não foi salvo.</p>}
        </section>}
      </div>
      <section className={card}>
        <h2 className="font-semibold text-lg text-gray-900">Histórico neste dispositivo</h2>
        <p>Somente datas e situação neste navegador e endereço. Gerado não confirma que o arquivo foi salvo. Limpar os dados do navegador apaga o histórico.</p>
        {!entries.length && <p>Nenhuma atividade registrada.</p>}
        <ul className="divide-y divide-rose-100 max-h-52 overflow-auto">{entries.map((entry, i) => (
          <li className="py-2" key={i}><strong>{entry.checked ? 'Conferido' : 'Gerado'}</strong> em {date(entry.at)} · Dados de {date(entry.readTime)}</li>
        ))}</ul>
      </section>
      <section className={card}>
        <h2 className="font-semibold text-lg text-gray-900">Recuperação assistida</h2>
        <p>Interrompa as edições, anote o horário do incidente e preserve o original. Confira a cópia anterior ao problema. Não envie a senha por mensagem.</p>
        <p>Com suporte autorizado, recupere em um banco novo e isolado, sem conexões com produção. Compare IDs, contagens, referências, saldos, versões e custos históricos. Revise mudanças posteriores antes de decidir qualquer retorno, que exige aprovação separada.</p>
      </section>
    </main>
  )
}
