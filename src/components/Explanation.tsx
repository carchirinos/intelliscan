import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { CheckCircle2, Loader2, Sparkles, Square, Volume2 } from 'lucide-react'
import type { Analysis } from '../lib/analyze'
import { aiSupported, AI_SIZE_LABEL, describeWithAI, explainWithAI, loadEngine } from '../lib/ai'
import { canSpeak, speak, stopSpeaking } from '../lib/speech'
import { Progress } from './ui'

export interface AIState { supported: boolean; state: 'idle' | 'loading' | 'writing' | 'done'; pct: number; label: string }

// IA en el dispositivo para reescribir la explicación. Si no pasa la validación se queda la original.
// Con describeText (documentos que no son recibos ni avisos), la IA resume ese texto en lugar de reescribir.
export function useAIExplain(a: Analysis, setA: Dispatch<SetStateAction<Analysis>>, describeText?: string) {
  const [ai, setAi] = useState<AIState>({ supported: false, state: 'idle', pct: 0, label: '' })
  const [aiUsed, setAiUsed] = useState(false)
  const [aiError, setAiError] = useState('')

  useEffect(() => { void aiSupported().then((s) => setAi((x) => ({ ...x, supported: s }))) }, [])

  async function runAI() {
    setAiError('')
    try {
      setAi((x) => ({ ...x, state: 'loading', pct: 0, label: 'Preparando la IA…' }))
      await loadEngine((pct, label) => setAi((x) => ({ ...x, pct, label })))
      setAi((x) => ({ ...x, state: 'writing' }))
      const original = a.summary
      const onToken = (t: string) => setA((prev) => ({ ...prev, summary: t }))
      const text = describeText ? await describeWithAI(describeText, onToken) : await explainWithAI(a, onToken)
      if (text) {
        setA((prev) => ({ ...prev, summary: text }))
        setAiUsed(true)
        setAi((x) => ({ ...x, state: 'done' }))
      } else {
        setA((prev) => ({ ...prev, summary: original }))
        setAi((x) => ({ ...x, state: 'idle' }))
        setAiError(describeText
          ? 'La IA no logró una descripción confiable de este texto, así que dejamos la original.'
          : 'La IA no logró mejorar esta explicación sin cambiar datos, así que dejamos la original, que es exacta.')
      }
    } catch (e) {
      console.error('IntelliScan IA:', e)
      setAi((x) => ({ ...x, state: 'idle' }))
      const quota = e instanceof Error && /quota/i.test(e.name + e.message)
      setAiError(quota
        ? 'Tu navegador no tiene espacio para guardar la IA (pasa en modo incógnito o con poco almacenamiento). La explicación automática sigue disponible.'
        : 'La IA no pudo correr en este dispositivo. La explicación automática sigue disponible.')
    }
  }

  const busyAI = ai.state === 'loading' || ai.state === 'writing'
  return { ai, aiUsed, aiError, busyAI, runAI }
}

export function ExplanationBox({ a, aiUsed, writing, heading = 'Lo que dice este papel', aiHeading = '✨ Explicación con IA' }: { a: Analysis; aiUsed: boolean; writing: boolean; heading?: string; aiHeading?: string }) {
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => () => stopSpeaking(), [])

  function toggleSpeak() {
    if (speaking) { stopSpeaking(); setSpeaking(false); return }
    setSpeaking(true)
    speak(`${a.summary} ${a.actions.length ? 'Qué hacer: ' + a.actions.join('. ') : ''}`, () => setSpeaking(false))
  }

  return (
    <div className="rounded-3xl bg-gradient-to-br from-brand-50 to-violet-50 p-5 ring-1 ring-brand-100">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-brand-700">{aiUsed ? aiHeading : heading}</p>
        {canSpeak() && (
          <button onClick={toggleSpeak} className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-brand-100">
            {speaking ? <><Square className="size-4" /> Detener</> : <><Volume2 className="size-4" /> Escuchar</>}
          </button>
        )}
      </div>
      <p className="text-[1.05rem] leading-relaxed text-slate-800">{a.summary}{writing && <span className="ml-1 inline-block h-4 w-1.5 animate-pulse bg-brand-500 align-middle" />}</p>
      {a.actions.length > 0 && (
        <ul className="mt-4 space-y-2">
          {a.actions.map((act) => (
            <li key={act} className="flex gap-2 text-slate-700"><CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />{act}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AIButton({ ai, onRun }: { ai: AIState; onRun: () => void }) {
  if (!ai.supported || ai.state === 'done') return null
  if (ai.state === 'loading') return <Progress value={ai.pct} label={ai.label} />
  if (ai.state === 'writing') return <p className="flex items-center gap-2 text-sm font-medium text-brand-700"><Loader2 className="size-4 animate-spin" /> La IA está escribiendo…</p>
  return (
    <button onClick={onRun} className="btn w-full flex-wrap gap-x-2 gap-y-0.5 bg-slate-900 text-white hover:bg-slate-800">
      <span className="inline-flex items-center gap-2"><Sparkles className="size-5 text-amber-300" /> Explicar con IA en mi dispositivo</span>
      <span className="w-full text-xs font-normal text-slate-300 sm:w-auto">La primera vez descarga {AI_SIZE_LABEL()}</span>
    </button>
  )
}
