// IA generativa en el dispositivo: un modelo abierto (Qwen 2.5 de Hugging Face) corre en el
// navegador con WebGPU gracias a WebLLM. Gratis, privado: el texto no sale del dispositivo.
import type { MLCEngine } from '@mlc-ai/web-llm'
import { KIND_LABEL, longDate, money, type Analysis } from './analyze'

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
export const AI_MODEL = () => (isMobile() ? 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC' : 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC')
export const AI_SIZE_LABEL = () => (isMobile() ? 'unos 400 MB' : 'cerca de 1 GB')

export async function aiSupported(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu
  if (!gpu) return false
  try {
    return !!(await gpu.requestAdapter())
  } catch {
    return false
  }
}

let enginePromise: Promise<MLCEngine> | null = null

export function loadEngine(onProgress: (pct: number, label: string) => void): Promise<MLCEngine> {
  if (!enginePromise) {
    enginePromise = import('@mlc-ai/web-llm')
      .then(({ CreateMLCEngine }) =>
        CreateMLCEngine(AI_MODEL(), {
          initProgressCallback: (r) => onProgress(Math.round(r.progress * 100), r.progress < 1 ? 'Descargando la IA (solo la primera vez)…' : 'IA lista'),
        }),
      )
      .catch((e) => {
        enginePromise = null
        throw e
      })
  }
  return enginePromise
}

const SYSTEM = `Eres IntelliScan, un asistente que explica papeles de la vida diaria a personas sin conocimientos técnicos, incluidas personas mayores.
Responde en español de México, con palabras sencillas y en segunda persona (tú).
Escribe un solo párrafo de 3 a 5 oraciones cortas, máximo 90 palabras: qué es el papel, qué tiene que hacer la persona y para cuándo.
Usa solo datos que aparezcan en el texto o en los datos detectados; si algo no está claro, dilo. No inventes montos, fechas ni nombres.
No repitas números de cuenta, CURP ni RFC. No des consejos médicos ni legales más allá de lo escrito; sugiere consultar a la persona o institución indicada.`

export async function explainWithAI(a: Analysis, onToken: (textSoFar: string) => void): Promise<string> {
  const engine = await loadEngine(() => {})
  const facts = [
    `Tipo detectado: ${KIND_LABEL[a.kind]}`,
    a.issuer && `Emisor: ${a.issuer}`,
    a.amount != null && `Monto: ${money(a.amount)}`,
    a.dueDate && `Fecha límite o importante: ${longDate(a.dueDate)}`,
  ].filter(Boolean).join('\n')
  const stream = await engine.chat.completions.create({
    stream: true,
    temperature: 0.3,
    max_tokens: 220,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `Datos detectados:\n${facts}\n\nTexto del papel (con datos sensibles ocultos):\n"""\n${a.excerpt.slice(0, 2200)}\n"""\n\nExplícame este papel.` },
    ],
  })
  let text = ''
  for await (const chunk of stream) {
    text += chunk.choices[0]?.delta?.content ?? ''
    onToken(text)
  }
  return text.trim().slice(0, 2000)
}
