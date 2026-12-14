import { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, ChevronDown, Download, FileDown, FileText, ImageUp, PencilLine, Loader2, RotateCcw, Save, Share2, ShieldCheck, Sparkles, Square, Volume2 } from 'lucide-react'
import { analyzeText, KIND_LABEL, rebuildSummary, type Analysis, type Kind } from '../lib/analyze'
import { readText, validateImage } from '../lib/ocr'
import { aiSupported, AI_SIZE_LABEL, explainWithAI, loadEngine } from '../lib/ai'
import { canSpeak, speak, stopSpeaking } from '../lib/speech'
import { backend, friendlyError } from '../lib/backend'
import { buildFile, canShareAtAll, canShareFile, cleanScannedText, downloadFile, preloadExportLibs, type DocFormat } from '../lib/exportDoc'
import { KindIcon, Progress } from './ui'

const EXAMPLES = [
  { file: '/ejemplos/recibo-luz.png', label: 'Recibo de luz' },
  { file: '/ejemplos/ticket-super.png', label: 'Ticket del súper' },
  { file: '/ejemplos/aviso-escuela.png', label: 'Aviso escolar' },
]

type Stage = { name: 'idle' } | { name: 'reading'; preview: string; pct: number; label: string } | { name: 'result'; preview: string; a: Analysis; raw: string }

export function ScanView({ onSaved }: { onSaved: () => void }) {
  const [stage, setStage] = useState<Stage>({ name: 'idle' })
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
      setStage({ name: 'result', preview, a: analyzeText(text), raw: text })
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
    return <ResultEditor initial={stage.a} preview={stage.preview} rawText={stage.raw} onDone={(saved) => { URL.revokeObjectURL(stage.preview); setStage({ name: 'idle' }); if (saved) onSaved() }} />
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

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="card rise relative overflow-hidden p-6 text-center sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-brand-100 blur-2xl" />
        <div className="relative">
          <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">¿Qué papel quieres entender?</h2>
          <p className="mt-2 text-slate-500">Toma una foto con buena luz, con el papel completo y derecho.</p>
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

function ResultEditor({ initial, preview, rawText, onDone }: { initial: Analysis; preview: string; rawText: string; onDone: (saved: boolean) => void }) {
  const [a, setA] = useState(initial)
  const [speaking, setSpeaking] = useState(false)
  const [ai, setAi] = useState<{ supported: boolean; state: 'idle' | 'loading' | 'writing' | 'done'; pct: number; label: string }>({ supported: false, state: 'idle', pct: 0, label: '' })
  const [aiUsed, setAiUsed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showText, setShowText] = useState(false)
  const [exporting, setExporting] = useState<'' | 'download' | 'share'>('')
  const [format, setFormat] = useState<DocFormat>('pdf')
  const [pendingShare, setPendingShare] = useState<File | null>(null)
  const [notice, setNotice] = useState('')
  const [canShare] = useState(canShareAtAll)
  const [reviewing, setReviewing] = useState(false)
  const [docText, setDocText] = useState(() => cleanScannedText(rawText))

  useEffect(() => { void aiSupported().then((s) => setAi((x) => ({ ...x, supported: s }))) }, [])

  function update(patch: Partial<Analysis>, rebuild = true) {
    setA((prev) => (rebuild && !aiUsed ? rebuildSummary({ ...prev, ...patch }) : { ...prev, ...patch }))
  }

  async function runAI() {
    setError('')
    try {
      setAi((x) => ({ ...x, state: 'loading', pct: 0, label: 'Preparando la IA…' }))
      await loadEngine((pct, label) => setAi((x) => ({ ...x, pct, label })))
      setAi((x) => ({ ...x, state: 'writing' }))
      const original = a.summary
      const text = await explainWithAI(a, (t) => setA((prev) => ({ ...prev, summary: t })))
      if (text) {
        setA((prev) => ({ ...prev, summary: text }))
        setAiUsed(true)
        setAi((x) => ({ ...x, state: 'done' }))
      } else {
        setA((prev) => ({ ...prev, summary: original }))
        setAi((x) => ({ ...x, state: 'idle' }))
        setError('La IA no logró mejorar esta explicación sin cambiar datos, así que dejamos la original, que es exacta.')
      }
    } catch (e) {
      console.error('IntelliScan IA:', e)
      setAi((x) => ({ ...x, state: 'idle' }))
      const quota = e instanceof Error && /quota/i.test(e.name + e.message)
      setError(quota
        ? 'Tu navegador no tiene espacio para guardar la IA (pasa en modo incógnito o con poco almacenamiento). La explicación automática sigue disponible.'
        : 'La IA no pudo correr en este dispositivo. La explicación automática sigue disponible.')
    }
  }

  function toggleSpeak() {
    if (speaking) { stopSpeaking(); setSpeaking(false); return }
    setSpeaking(true)
    speak(`${a.summary} ${a.actions.length ? 'Qué hacer: ' + a.actions.join('. ') : ''}`, () => setSpeaking(false))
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

  function makeFile() {
    return buildFile(format, docText, a.title || KIND_LABEL[a.kind])
  }

  async function downloadDoc() {
    setError('')
    setNotice('')
    setExporting('download')
    try {
      downloadFile(await makeFile())
    } catch (e) {
      console.error('IntelliScan exportar:', e)
      setError('No pude crear el archivo. Revisa tu internet e intenta de nuevo.')
    } finally {
      setExporting('')
    }
  }

  // El navegador solo abre el menú de compartir justo después de un toque. Si preparar el archivo
  // tardó demasiado, se ofrece un segundo botón con el archivo ya listo; si tampoco se puede, se descarga.
  async function shareNow(file: File, secondTry: boolean) {
    try {
      await navigator.share({ files: [file], title: file.name })
      setPendingShare(null)
    } catch (e) {
      const name = e instanceof Error ? e.name : ''
      if (name === 'AbortError') { setPendingShare(null); return }
      if (name === 'NotAllowedError' && !secondTry) { setPendingShare(file); return }
      setPendingShare(null)
      downloadFile(file)
      setNotice('No se pudo abrir el menú de compartir, así que descargué el archivo. Puedes subirlo a Google Drive desde tus descargas.')
    }
  }

  async function shareDoc() {
    setError('')
    setNotice('')
    setPendingShare(null)
    setExporting('share')
    try {
      const file = await makeFile()
      if (canShareFile(file)) {
        await shareNow(file, false)
      } else {
        downloadFile(file)
        setNotice(format === 'word'
          ? 'Tu navegador no permite compartir archivos Word, así que lo descargué. Puedes subirlo a Google Drive desde tus descargas, o elegir PDF, que sí se puede compartir.'
          : 'Tu navegador no permite compartir este archivo, así que lo descargué. Puedes subirlo a Google Drive desde tus descargas.')
      }
    } catch (e) {
      console.error('IntelliScan compartir:', e)
      setError('No pude crear el archivo. Revisa tu internet e intenta de nuevo.')
    } finally {
      setExporting('')
    }
  }

  const busyAI = ai.state === 'loading' || ai.state === 'writing'

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 lg:grid-cols-[1fr_1.4fr]">
      <div className="card rise hidden overflow-hidden lg:block">
        <img src={preview} alt="Foto del papel" className="max-h-[75vh] w-full bg-slate-900 object-contain" />
      </div>

      <div className="card rise space-y-5 p-5 sm:p-7">
        <div className="flex items-start gap-4">
          <KindIcon kind={a.kind} className="size-14 [&>svg]:size-7" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-brand-600">{KIND_LABEL[a.kind]}</p>
            <h2 className="truncate text-2xl font-extrabold tracking-tight text-slate-900">{a.title}</h2>
          </div>
        </div>

        <div className="rounded-3xl bg-gradient-to-br from-brand-50 to-violet-50 p-5 ring-1 ring-brand-100">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-brand-700">{aiUsed ? '✨ Explicación con IA' : 'Lo que dice este papel'}</p>
            {canSpeak() && (
              <button onClick={toggleSpeak} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-brand-100">
                {speaking ? <><Square className="size-4" /> Detener</> : <><Volume2 className="size-4" /> Escuchar</>}
              </button>
            )}
          </div>
          <p className="text-[1.05rem] leading-relaxed text-slate-800">{a.summary}{ai.state === 'writing' && <span className="ml-1 inline-block h-4 w-1.5 animate-pulse bg-brand-500 align-middle" />}</p>
          {a.actions.length > 0 && (
            <ul className="mt-4 space-y-2">
              {a.actions.map((act) => (
                <li key={act} className="flex gap-2 text-slate-700"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />{act}</li>
              ))}
            </ul>
          )}
        </div>

        {ai.supported && ai.state !== 'done' && (
          busyAI ? (
            ai.state === 'loading' ? <Progress value={ai.pct} label={ai.label} /> : <p className="flex items-center gap-2 text-sm font-medium text-brand-700"><Loader2 className="size-4 animate-spin" /> La IA está escribiendo…</p>
          ) : (
            <button onClick={() => void runAI()} className="btn w-full flex-wrap gap-x-2 gap-y-0.5 bg-slate-900 text-white hover:bg-slate-800">
              <span className="inline-flex items-center gap-2"><Sparkles className="size-5 text-amber-300" /> Explicar con IA en mi dispositivo</span>
              <span className="w-full text-xs font-normal text-slate-300 sm:w-auto">La primera vez descarga {AI_SIZE_LABEL()}</span>
            </button>
          )
        )}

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

        <div className="rounded-3xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><FileDown className="size-4 text-brand-600" /> Convertir el texto a documento</p>
          {!reviewing ? (
            <>
              <p className="mt-1 text-xs text-slate-500">Descarga el texto completo que leí como Word o PDF. Antes podrás revisarlo y corregirlo. El archivo se crea en tu dispositivo.</p>
              <button className="btn-ghost mt-3 w-full py-2.5 text-sm" onClick={() => { setReviewing(true); preloadExportLibs() }}>
                <PencilLine className="size-5 text-brand-600" /> Revisar el texto y descargar
              </button>
            </>
          ) : (
            <>
              <label htmlFor="doc-text" className="mt-1 block text-xs text-slate-500">Revisa el texto que leí y corrige lo que no coincida con tu papel. Esto es exactamente lo que tendrá el archivo.</label>
              <textarea id="doc-text" className="field mt-3 min-h-64 resize-y bg-white font-sans text-base leading-relaxed ring-slate-200" rows={12} spellCheck lang="es" value={docText} onChange={(e) => { setDocText(e.target.value); setPendingShare(null) }} />
              {docText !== cleanScannedText(rawText) && (
                <button className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => { setDocText(cleanScannedText(rawText)); setPendingShare(null) }}>
                  <RotateCcw className="size-3.5" /> Volver al texto original
                </button>
              )}
              <div className="mt-3 flex gap-1 rounded-2xl bg-white p-1 ring-1 ring-slate-200" role="group" aria-label="Formato del archivo">
                {(['word', 'pdf'] as const).map((f) => (
                  <button key={f} aria-pressed={format === f} onClick={() => { setFormat(f); setPendingShare(null); setNotice('') }}
                    className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold transition ${format === f ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200' : 'text-slate-500 hover:text-slate-800'}`}>
                    <FileText className={`size-4 ${f === 'word' ? 'text-blue-600' : 'text-red-600'}`} /> {f === 'word' ? 'Word' : 'PDF'}
                  </button>
                ))}
              </div>
              <div className={`mt-3 grid gap-3 ${canShare ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <button className="btn-ghost py-2.5 text-sm" onClick={() => void downloadDoc()} disabled={!!exporting || !docText.trim()}>
                  {exporting === 'download' ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5 text-brand-600" />} Descargar
                </button>
                {canShare && (
                  <button className="btn-ghost py-2.5 text-sm" onClick={() => void shareDoc()} disabled={!!exporting || !docText.trim()}>
                    {exporting === 'share' ? <Loader2 className="size-5 animate-spin" /> : <Share2 className="size-5 text-brand-600" />} Compartir
                  </button>
                )}
              </div>
              {canShare && <p className="mt-2 text-xs text-slate-500">Con Compartir lo guardas en Google Drive o lo mandas por WhatsApp o correo.</p>}
              {pendingShare && (
                <button className="btn-primary mt-3 w-full py-2.5 text-sm" onClick={() => void shareNow(pendingShare, true)}>
                  <Share2 className="size-5" /> Archivo listo: toca para compartir
                </button>
              )}
              {notice && <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800" role="status">{notice}</p>}
            </>
          )}
        </div>

        {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">{error}</p>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button className="btn-ghost" onClick={() => { stopSpeaking(); onDone(false) }} disabled={saving || busyAI}><RotateCcw className="size-5" /> Escanear otro</button>
          <button className="btn-primary flex-1" onClick={() => void save()} disabled={saving || busyAI}><Save className="size-5" /> {saving ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </div>
    </div>
  )
}
