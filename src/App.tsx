import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, FolderOpen, LogOut, PiggyBank, ScanLine } from 'lucide-react'
import { backend, type DocumentRow } from './lib/backend'
import { AuthScreen } from './components/AuthScreen'
import { ScanView } from './components/ScanView'
import { GastosView, HistorialView, PendientesView } from './components/DocViews'
import { Logo } from './components/ui'
import { HeroBanner } from './components/Backdrop'

type Tab = 'escanear' | 'pendientes' | 'gastos' | 'historial'
const TABS: { id: Tab; label: string; icon: typeof ScanLine }[] = [
  { id: 'escanear', label: 'Escanear', icon: ScanLine },
  { id: 'pendientes', label: 'Pendientes', icon: CalendarClock },
  { id: 'gastos', label: 'Gastos', icon: PiggyBank },
  { id: 'historial', label: 'Historial', icon: FolderOpen },
]

interface User { id: string; name?: string | null; email?: string | null }

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('escanear')
  const [docs, setDocs] = useState<DocumentRow[]>([])
  const [loadError, setLoadError] = useState(false)
  const [toast, setToast] = useState('')

  const refreshSession = useCallback(async () => {
    const { data } = await backend().auth.getSession()
    setUser((data?.session?.user as User | undefined) ?? null)
  }, [])

  const loadDocs = useCallback(async () => {
    const { data, error } = await backend()
      .from('documents')
      .select('id, kind, title, issuer, summary, actions, amount, due_date, doc_date, category, status, excerpt, ai_explained, created_at')
      .order('created_at', { ascending: false })
      .limit(300)
    setLoadError(!!error)
    if (!error) setDocs((data as DocumentRow[]).map((d) => ({ ...d, amount: d.amount == null ? null : Number(d.amount) })))
  }, [])

  useEffect(() => { void refreshSession() }, [refreshSession])
  useEffect(() => { if (user) void loadDocs() }, [user, loadDocs])

  async function signOut() {
    await backend().auth.signOut()
    setDocs([])
    setTab('escanear')
    setUser(null)
  }

  if (user === undefined) {
    return <div className="grid min-h-dvh place-items-center bg-brand-900"><div className="animate-pulse"><Logo size={64} /></div></div>
  }
  if (!user) return <AuthScreen onSignedIn={() => void refreshSession()} />

  const pendingCount = docs.filter((d) => d.status === 'pendiente').length
  const firstName = (user.name || user.email || '').split(/[\s@]/)[0]

  return (
    <div className="min-h-dvh pb-28 sm:pb-10">
      <header className="glass sticky top-0 z-20 border-b border-slate-200/70">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <Logo size={34} />
          <span className="text-lg font-extrabold tracking-tight text-slate-900">IntelliScan</span>
          <nav className="ml-6 hidden gap-1 sm:flex">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`relative rounded-xl px-4 py-2 text-sm font-semibold transition ${tab === t.id ? 'bg-brand-50 text-brand-700' : 'text-slate-500 hover:text-slate-800'}`}>
                {t.label}
                {t.id === 'pendientes' && pendingCount > 0 && <span className="ml-1.5 rounded-full bg-red-500 px-1.5 text-xs text-white">{pendingCount}</span>}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-sm text-slate-500 md:inline">Hola, <b className="text-slate-700">{firstName}</b></span>
            <button onClick={() => void signOut()} className="grid size-10 place-items-center rounded-xl text-slate-500 hover:bg-slate-100" aria-label="Cerrar sesión" title="Cerrar sesión"><LogOut className="size-5" /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6">
        {tab !== 'escanear' && (
          <h1 className="mb-5 text-3xl font-extrabold tracking-tight text-slate-900">{TABS.find((t) => t.id === tab)!.label}</h1>
        )}
        {loadError && <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">No pudimos cargar tus documentos. Revisa tu internet y recarga la página.</p>}
        {tab === 'escanear' && <HeroBanner name={firstName} pending={pendingCount} />}
        {tab === 'escanear' && <ScanView onSaved={() => { void loadDocs(); setToast('Guardado ✓'); setTimeout(() => setToast(''), 2500); setTab('historial') }} />}
        {tab === 'pendientes' && <PendientesView docs={docs} onChanged={() => void loadDocs()} />}
        {tab === 'gastos' && <GastosView docs={docs} />}
        {tab === 'historial' && <HistorialView docs={docs} onChanged={() => void loadDocs()} />}
      </main>

      {toast && <div className="rise fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xl">{toast}</div>}

      <nav className="glass fixed inset-x-0 bottom-0 z-20 border-t border-slate-200/70 pb-[env(safe-area-inset-bottom)] sm:hidden">
        <div className="grid grid-cols-4">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)} className={`relative flex flex-col items-center gap-1 py-3 text-xs font-semibold ${tab === id ? 'text-brand-600' : 'text-slate-400'}`}>
              <Icon className="size-6" strokeWidth={tab === id ? 2.4 : 2} />
              {label}
              {id === 'pendientes' && pendingCount > 0 && <span className="absolute right-[28%] top-2 size-2.5 rounded-full bg-red-500" />}
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
