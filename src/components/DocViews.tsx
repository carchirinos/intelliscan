import { useMemo, useState } from 'react'
import { CalendarCheck, Check, ChevronLeft, ChevronRight, FolderSearch, PiggyBank, Search, Trash2, Undo2, Volume2 } from 'lucide-react'
import { KIND_LABEL, longDate, money, type Kind } from '../lib/analyze'
import { backend, friendlyError, type DocumentRow } from '../lib/backend'
import { speak } from '../lib/speech'
import { DueBadge, EmptyState, KindIcon, KIND_STYLE } from './ui'

function DocItem({ doc, onChanged }: { doc: DocumentRow; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function run(op: () => PromiseLike<{ error: unknown }>) {
    setBusy(true)
    setError('')
    const { error } = await op()
    setBusy(false)
    if (error) setError(friendlyError(error as { code?: string }))
    else onChanged()
  }

  const toggleDone = () => run(() => backend().from('documents').update({ status: doc.status === 'hecho' ? 'pendiente' : 'hecho' }).eq('id', doc.id))
  const remove = () => { if (confirm('¿Borrar este documento? No se puede deshacer.')) void run(() => backend().from('documents').delete().eq('id', doc.id)) }

  return (
    <li className="card rise overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-4 p-4 text-left sm:p-5" aria-expanded={open}>
        <KindIcon kind={doc.kind} />
        <div className="min-w-0 flex-1">
          <p className={`truncate font-bold text-slate-900 ${doc.status === 'hecho' ? 'line-through decoration-2 opacity-60' : ''}`}>{doc.title}</p>
          <p className="truncate text-sm text-slate-500">
            {doc.amount != null && <span className="font-semibold text-slate-700">{money(doc.amount)} · </span>}
            {doc.due_date ? `Fecha: ${longDate(doc.due_date)}` : doc.doc_date ? longDate(doc.doc_date) : KIND_LABEL[doc.kind]}
          </p>
        </div>
        {doc.due_date && doc.status !== 'info' && <DueBadge date={doc.due_date} done={doc.status === 'hecho'} />}
      </button>
      {open && (
        <div className="space-y-4 border-t border-slate-100 bg-slate-50/60 p-4 sm:p-5">
          <p className="leading-relaxed text-slate-700">{doc.ai_explained && <span className="mr-1">✨</span>}{doc.summary}</p>
          {doc.actions.length > 0 && (
            <ul className="space-y-1.5 text-sm text-slate-600">
              {doc.actions.map((a) => <li key={a} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />{a}</li>)}
            </ul>
          )}
          {error && <p className="text-sm font-medium text-red-700" role="alert">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {doc.status !== 'info' && (
              <button className="btn-ghost py-2 text-sm" disabled={busy} onClick={() => void toggleDone()}>
                {doc.status === 'hecho' ? <><Undo2 className="size-4" /> Marcar pendiente</> : <><Check className="size-4" /> Ya lo hice</>}
              </button>
            )}
            <button className="btn-ghost py-2 text-sm" onClick={() => speak(`${doc.summary} ${doc.actions.join('. ')}`)}><Volume2 className="size-4" /> Escuchar</button>
            <button className="btn-ghost py-2 text-sm text-red-600" disabled={busy} onClick={remove}><Trash2 className="size-4" /> Borrar</button>
          </div>
        </div>
      )}
    </li>
  )
}

export function PendientesView({ docs, onChanged }: { docs: DocumentRow[]; onChanged: () => void }) {
  const pending = docs.filter((d) => d.status === 'pendiente').sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999'))
  const done = docs.filter((d) => d.status === 'hecho').slice(0, 10)
  const totalDue = pending.reduce((s, d) => s + (d.amount ?? 0), 0)
  if (!pending.length && !done.length) {
    return <EmptyState icon={CalendarCheck} title="Sin pendientes" text="Cuando escanees un recibo o un aviso con fecha límite, aparecerá aquí para que no se te pase." />
  }
  return (
    <div className="space-y-5">
      {pending.length > 0 && (
        <div className="card rise flex items-center justify-between bg-gradient-to-br from-brand-600 to-violet-700 p-6 text-white">
          <div>
            <p className="text-sm font-medium text-indigo-100">Tienes {pending.length} {pending.length === 1 ? 'pendiente' : 'pendientes'}</p>
            <p className="text-3xl font-extrabold tracking-tight">{money(totalDue)}</p>
            <p className="text-sm text-indigo-100">por pagar en total</p>
          </div>
          <CalendarCheck className="size-14 text-white/30" />
        </div>
      )}
      <ul className="space-y-3">{pending.map((d) => <DocItem key={d.id} doc={d} onChanged={onChanged} />)}</ul>
      {done.length > 0 && (
        <>
          <h3 className="px-1 pt-2 text-sm font-bold uppercase tracking-wide text-slate-400">Ya resueltos</h3>
          <ul className="space-y-3">{done.map((d) => <DocItem key={d.id} doc={d} onChanged={onChanged} />)}</ul>
        </>
      )}
    </div>
  )
}

export function GastosView({ docs }: { docs: DocumentRow[] }) {
  const [offset, setOffset] = useState(0)
  const month = useMemo(() => {
    const d = new Date()
    d.setDate(1)
    d.setMonth(d.getMonth() + offset)
    return d
  }, [offset])
  const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`
  const items = docs.filter((d) => d.amount != null && (d.kind === 'ticket' || d.kind === 'servicio' || d.status === 'hecho') && (d.doc_date ?? d.created_at.slice(0, 10)).startsWith(key))
  const total = items.reduce((s, d) => s + (d.amount ?? 0), 0)
  const byCat = Object.entries(items.reduce<Record<string, number>>((acc, d) => {
    const c = d.category ?? 'Otros'
    acc[c] = (acc[c] ?? 0) + (d.amount ?? 0)
    return acc
  }, {})).sort((a, b) => b[1] - a[1])
  const colors = ['from-brand-500 to-violet-500', 'from-emerald-400 to-teal-500', 'from-amber-400 to-orange-500', 'from-sky-400 to-blue-500', 'from-rose-400 to-pink-500', 'from-slate-400 to-slate-500']
  const raw = month.toLocaleDateString('es-MX', { month: 'long', year: 'numeric' })
  const label = raw.charAt(0).toUpperCase() + raw.slice(1)

  return (
    <div className="space-y-5">
      <div className="card rise p-6">
        <div className="flex items-center justify-between">
          <button className="grid size-10 place-items-center rounded-full hover:bg-slate-100" onClick={() => setOffset((o) => o - 1)} aria-label="Mes anterior"><ChevronLeft /></button>
          <p className="font-bold text-slate-700">{label}</p>
          <button className="grid size-10 place-items-center rounded-full hover:bg-slate-100 disabled:opacity-30" disabled={offset >= 0} onClick={() => setOffset((o) => o + 1)} aria-label="Mes siguiente"><ChevronRight /></button>
        </div>
        <p className="mt-4 text-center text-sm font-medium text-slate-500">Gastaste</p>
        <p className="text-center text-4xl font-extrabold tracking-tight text-slate-900">{money(total)}</p>
        <p className="text-center text-sm text-slate-500">en {items.length} {items.length === 1 ? 'papel' : 'papeles'}</p>
        {byCat.length > 0 && (
          <div className="mt-6 space-y-3">
            {byCat.map(([cat, v], i) => (
              <div key={cat}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-semibold text-slate-700">{cat}</span><span className="tabular-nums text-slate-500">{money(v)}</span></div>
                <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full bg-gradient-to-r ${colors[i % colors.length]}`} style={{ width: `${Math.max(4, (v / total) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {items.length === 0 && <EmptyState icon={PiggyBank} title="Sin gastos este mes" text="Escanea tus tickets y recibos pagados y aquí verás en qué se va tu dinero." />}
    </div>
  )
}

export function HistorialView({ docs, onChanged }: { docs: DocumentRow[]; onChanged: () => void }) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<Kind | 'todos'>('todos')
  const n = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const list = docs.filter((d) => (kind === 'todos' || d.kind === kind) && (!q || n(`${d.title} ${d.issuer ?? ''} ${d.summary}`).includes(n(q))))
  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
        <input className="field pl-12" placeholder="Buscar en tus papeles…" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} />
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {(['todos', ...Object.keys(KIND_LABEL)] as (Kind | 'todos')[]).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${kind === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
            {k !== 'todos' && <span className={`mr-2 inline-block size-2 rounded-full ${KIND_STYLE[k].dot}`} />}
            {k === 'todos' ? 'Todos' : KIND_LABEL[k].split(' ')[0] === 'Documento' ? 'Oficial' : KIND_LABEL[k].split(' ').slice(0, 2).join(' ').replace(/ de$| o$/, '')}
          </button>
        ))}
      </div>
      {list.length ? <ul className="space-y-3">{list.map((d) => <DocItem key={d.id} doc={d} onChanged={onChanged} />)}</ul>
        : <EmptyState icon={FolderSearch} title={docs.length ? 'Nada coincide' : 'Aún no hay papeles'} text={docs.length ? 'Prueba con otra palabra o tipo.' : 'Escanea tu primer papel y aquí quedará guardado.'} />}
    </div>
  )
}
