import { useEffect, useRef, useState } from 'react'
import { Camera, ChevronDown, FileText, ImageUp, RotateCcw, Save, ScanSearch, ShieldCheck, Sparkles } from 'lucide-react'
import { analyzeText, describeDocument, KIND_LABEL, maskSensitive, rebuildSummary, type Analysis, type Kind } from '../lib/analyze'
import { readText, validateImage } from '../lib/ocr'
import { stopSpeaking } from '../lib/speech'
import { backend, friendlyError } from '../lib/backend'
import { KindIcon, Progress } from './ui'
import { ExportPanel } from './ExportPanel'
import { AIButton, ExplanationBox, useAIExplain } from './Explanation'

const EXAMPLES = [
  { file: '/ejemplos/recibo-luz.png', label: 'Recibo de luz' },
  { file: '/ejemplos/ticket-super.png', label: 'Ticket del súper' },
  { file: '/ejemplos/aviso-escuela.png', label: 'Aviso escolar' },
]

type Mode = 'entender' | 'digitalizar'

const MODES: { id: Mode; label: string; hint: string; icon: typeof ScanSearch; title: string; subtitle: string }[] = [
  {
    id: 'entender', label: 'Entender un papel', hint: 'Qué es, cuánto y para cuándo', icon: ScanSearch,
    title: '¿Qué papel quieres entender?', subtitle: 'Toma una foto con buena luz, con el papel completo y derecho.',
  },
  {
    id: 'digitalizar', label: 'Digitalizar a Word o PDF', hint: 'Pasa el texto a un documento', icon: FileText,
    title: '¿Qué documento quieres digitalizar?', subtitle: 'Paso el texto de la foto a un Word o PDF que puedes corregir, descargar o mandar a Google Drive.',
  },
]

type Stage =
  | { name: 'idle' }
  | { name: 'reading'; preview: string; pct: number; label: string }
  | { name: 'result'; mode: Mode; preview: string; a: Analysis; raw: string }

export function ScanView({ onSaved }: { onSaved: () => void }) {
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
  // Recuerda el último servicio elegido, para que una recarga no regrese a "Entender".
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('intelliscan:modo') === 'digitalizar' ? 'digitalizar' : 'entender'))
  useEffect(() => { localStorage.setItem('intelliscan:modo', mode) }, [mode])
  const [error, setError] = useState('')
  const cameraRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => stopSpeaking(), [])

  async function process(blob: Blob) {
    setError('')
    const preview = URL.createObjectURL(blob)
    setStage({ name: 'reading', preview, pct: 0, label: 'Preparando…' })
    try {
      const text = await readText(blob, (pct, label) => setStage({ name: 'reading', preview, pct, label }))
      if (text.replace(/\s/g, '').length < 15) {
        setStage({ name: 'idle' })
        setError('No alcancé a leer texto en la foto. Intenta con más luz, sin sombras y con el papel completo y derecho.')
        return
      }
      setStage({ name: 'result', mode, preview, a: analyzeText(text), raw: text })
    } catch {
      setStage({ name: 'idle' })
      setError('No pude leer la foto. Revisa tu internet (la primera vez se descarga el lector) e intenta de nuevo.')
    }
  }

  function onFile(file: File | undefined) {
    if (!file) return
    const problem = validateImage(file)
    if (problem) return setError(problem)
    void process(file)
  }

  async function tryExample(path: string) {
    const res = await fetch(path)
    void process(await res.blob())
  }

  if (stage.name === 'result') {
    const done = (saved: boolean) => { URL.revokeObjectURL(stage.preview); setStage({ name: 'idle' }); if (saved) onSaved() }
    return stage.mode === 'digitalizar'
      ? <DigitizeView initial={stage.a} preview={stage.preview} rawText={stage.raw} onDone={() => done(false)} />
      : <ResultEditor initial={stage.a} preview={stage.preview} rawText={stage.raw} onDone={done} />
  }

  if (stage.name === 'reading') {
    return (
      <div className="card rise mx-auto max-w-xl overflow-hidden">
        <div className="relative aspect-[4/5] max-h-[55vh] w-full overflow-hidden bg-slate-900">
          <img src={stage.preview} alt="Foto del papel" className="h-full w-full object-contain opacity-80" />
          <div className="scan-line absolute inset-x-4 h-1 rounded-full bg-gradient-to-r from-transparent via-amber-300 to-transparent shadow-[0_0_24px_6px_rgba(252,211,77,0.55)]" />
        </div>
        <div className="space-y-3 p-6">
          <Progress value={stage.pct} label={stage.label} />
          <p className="flex items-center gap-2 text-sm text-slate-500"><ShieldCheck className="size-4 text-emerald-600" /> La lectura ocurre en tu dispositivo. La foto no se sube a internet.</p>
        </div>
      </div>
    )
  }

  const current = MODES.find((m) => m.id === mode)!

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="card rise relative overflow-hidden p-6 text-center sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-brand-100 blur-2xl" />
        <div className="relative">
          <div className="mb-6 grid grid-cols-2 gap-3 text-left" role="radiogroup" aria-label="¿Qué quieres hacer?">
            {MODES.map(({ id, label, hint, icon: Icon }) => {
              const selected = mode === id
              return (
                <button key={id} role="radio" aria-checked={selected} onClick={() => { setMode(id); setError('') }}
                  className={`rounded-2xl p-3 text-left transition sm:p-4 ${selected ? 'bg-brand-50 ring-2 ring-brand-500' : 'bg-white ring-1 ring-slate-200 hover:ring-brand-300'}`}>
                  <span className={`grid size-10 place-items-center rounded-xl ${selected ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500'}`}><Icon className="size-5" /></span>
                  <span className={`mt-2 block text-sm font-bold leading-tight ${selected ? 'text-brand-800' : 'text-slate-800'}`}>{label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
                </button>
              )
            })}
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">{current.title}</h2>
          <p className="mt-2 text-slate-500">{current.subtitle}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button className="btn-primary py-4 text-lg" onClick={() => cameraRef.current?.click()}>
              <Camera className="size-6" /> Tomar foto
            </button>
            <button className="btn-ghost py-4 text-lg" onClick={() => fileRef.current?.click()}>
              <ImageUp className="size-6" /> Subir imagen
            </button>
          </div>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          {error && <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-left text-sm font-medium text-red-700" role="alert">{error}</p>}
        </div>
      </div>

      <div className="card rise p-5">
        <p className="mb-3 text-sm font-semibold text-slate-600">¿No tienes un papel a la mano? Prueba con un ejemplo:</p>
        <div className="grid grid-cols-3 gap-3">
          {EXAMPLES.map((ex) => (
            <button key={ex.file} onClick={() => void tryExample(ex.file)} className="group overflow-hidden rounded-2xl ring-1 ring-slate-200 transition hover:ring-brand-500">
              <img src={ex.file} alt="" className="aspect-[3/4] w-full object-cover object-top transition group-hover:scale-105" />
              <span className="block bg-white px-2 py-2 text-xs font-semibold text-slate-700">{ex.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function PhotoCard({ preview }: { preview: string }) {
  return (
    <div className="card rise hidden overflow-hidden lg:block">
      <img src={preview} alt="Foto del papel" className="max-h-[75vh] w-full bg-slate-900 object-contain" />
    </div>
  )
}

// Servicio "Entender un papel": explicación, voz, IA opcional, corrección de datos y guardado.
function ResultEditor({ initial, preview, rawText, onDone }: { initial: Analysis; preview: string; rawText: string; onDone: (saved: boolean) => void }) {
  const [a, setA] = useState(initial)
  const { ai, aiUsed, aiError, busyAI, runAI } = useAIExplain(a, setA)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showText, setShowText] = useState(false)

  function update(patch: Partial<Analysis>, rebuild = true) {
    setA((prev) => (rebuild && !aiUsed ? rebuildSummary({ ...prev, ...patch }) : { ...prev, ...patch }))
  }

  async function save() {
    setSaving(true)
    setError('')
    const { error } = await backend().from('documents').insert({
      kind: a.kind,
      title: a.title.trim().slice(0, 120) || KIND_LABEL[a.kind],
      issuer: a.issuer?.slice(0, 120) || null,
      summary: a.summary.trim().slice(0, 2000) || KIND_LABEL[a.kind],
      actions: a.actions.slice(0, 10),
      amount: a.amount,
      due_date: a.dueDate,
      doc_date: a.docDate,
      category: a.category,
      status: a.status,
      excerpt: a.excerpt.slice(0, 3000),
      ai_explained: aiUsed,
    })
    setSaving(false)
    if (error) setError(friendlyError(error))
    else { stopSpeaking(); onDone(true) }
  }

  const message = error || aiError

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 lg:grid-cols-[1fr_1.4fr]">
      <PhotoCard preview={preview} />

      <div className="card rise space-y-5 p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <KindIcon kind={a.kind} className="size-14 [&>svg]:size-7" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-600">{KIND_LABEL[a.kind]}</p>
            <h2 className="truncate text-2xl font-extrabold tracking-tight text-slate-900">{a.title}</h2>
          </div>
        </div>

        <ExplanationBox a={a} aiUsed={aiUsed} writing={ai.state === 'writing'} />
        <AIButton ai={ai} onRun={() => void runAI()} />

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-3 text-sm font-bold text-slate-900">Revisa y corrige si algo no coincide</legend>
          <div>
            <label className="label" htmlFor="kind">Tipo</label>
            <select id="kind" className="field" value={a.kind} onChange={(e) => update({ kind: e.target.value as Kind })}>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="title">Título</label>
            <input id="title" className="field" maxLength={120} value={a.title} onChange={(e) => update({ title: e.target.value }, false)} />
          </div>
          <div>
            <label className="label" htmlFor="amount">Monto (MXN)</label>
            <input id="amount" className="field" type="number" inputMode="decimal" min={0} max={9999999} step="0.01" value={a.amount ?? ''} onChange={(e) => update({ amount: e.target.value === '' ? null : Math.max(0, Number(e.target.value)) })} placeholder="Sin monto" />
          </div>
          <div>
            <label className="label" htmlFor="due">{a.kind === 'ticket' ? 'Fecha de compra' : 'Fecha límite o importante'}</label>
            <input id="due" className="field" type="date" value={(a.kind === 'ticket' ? a.docDate : a.dueDate) ?? ''} onChange={(e) => update(a.kind === 'ticket' ? { docDate: e.target.value || null } : { dueDate: e.target.value || null })} />
          </div>
        </fieldset>

        <div>
          <button onClick={() => setShowText((s) => !s)} className="flex items-center gap-1 text-sm font-semibold text-slate-500">
            <ChevronDown className={`size-4 transition ${showText ? 'rotate-180' : ''}`} /> Ver el texto que leí (con datos sensibles ocultos)
          </button>
          {showText && <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-2xl bg-slate-100 p-4 font-sans text-sm text-slate-600">{a.excerpt}</pre>}
        </div>

        <ExportPanel rawText={rawText} title={a.title || KIND_LABEL[a.kind]} />

        {message && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">{message}</p>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button className="btn-ghost" onClick={() => { stopSpeaking(); onDone(false) }} disabled={saving || busyAI}><RotateCcw className="size-5" /> Escanear otro</button>
          <button className="btn-primary flex-1" onClick={() => void save()} disabled={saving || busyAI}><Save className="size-5" /> {saving ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}

// Servicio "Digitalizar a Word o PDF": el texto leído, listo para revisar y convertir,
// y si la persona quiere, una descripción del documento (con IA en el dispositivo).
function DigitizeView({ initial, preview, rawText, onDone }: { initial: Analysis; preview: string; rawText: string; onDone: () => void }) {
  const [a, setA] = useState(() => ({ ...initial, ...describeDocument(rawText, initial) }))
  // Si no es un papel conocido, la IA resume el texto (con datos sensibles ya ocultos).
  const [describeText] = useState(() => (initial.kind === 'otro' ? maskSensitive(rawText) : undefined))
  const { ai, aiUsed, aiError, busyAI, runAI } = useAIExplain(a, setA, describeText)
  const [describe, setDescribe] = useState(false)

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 lg:grid-cols-[1fr_2fr]">
      <PhotoCard preview={preview} />

      <div className="card rise space-y-5 p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-brand-100 text-brand-700"><FileText className="size-7" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-600">Documento digitalizado</p>
            <h2 className="truncate text-2xl font-extrabold tracking-tight text-slate-900">{a.title}</h2>
          </div>
        </div>

        {!describe ? (
          <button className="btn-ghost w-full py-3 text-sm" onClick={() => setDescribe(true)}>
            <Sparkles className="size-5 text-amber-500" /> ¿Qué es este documento? Ver descripción
          </button>
        ) : (
          <div className="space-y-3">
            <ExplanationBox a={a} aiUsed={aiUsed} writing={ai.state === 'writing'} heading="Descripción del documento" aiHeading="✨ Descripción con IA" />
            <AIButton ai={ai} onRun={() => void runAI()} />
            {aiError && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">{aiError}</p>}
          </div>
        )}

        <ExportPanel rawText={rawText} title={a.title || KIND_LABEL[a.kind]} startOpen large />

        <button className="btn-ghost w-full" onClick={() => { stopSpeaking(); onDone() }} disabled={busyAI}><RotateCcw className="size-5" /> Digitalizar otro</button>
      </div>
    </div>
  )
}
