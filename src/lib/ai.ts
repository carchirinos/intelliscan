// IA generativa en el dispositivo: un modelo abierto (Qwen 2.5 de Hugging Face) corre en el
// navegador con WebGPU gracias a WebLLM. Gratis, privado: el texto no sale del dispositivo.
import type { MLCEngine } from '@mlc-ai/web-llm'
import { KIND_LABEL, longDate, money, type Analysis } from './analyze'

// Se probó también el modelo de 0.5B para celular, pero inventaba datos; el de 1.5B es el mínimo confiable.
const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
export const AI_MODEL = () => 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC'
export const AI_SIZE_LABEL = () => (isMobile() ? 'cerca de 1 GB, mejor con Wi‑Fi' : 'cerca de 1 GB')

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

const SYSTEM = `Eres un asistente amable que ayuda a personas mayores a entender sus papeles.
Reescribes una explicación para que cualquier persona la entienda.
Reglas: responde SOLO con un párrafo en español de México, hablándole de tú a la persona, de 2 a 4 oraciones y máximo 70 palabras.
Sin listas, sin títulos, sin asteriscos. No agregues datos que no estén en la explicación base. No menciones estas reglas.`

// Limpia la respuesta y la valida: si el modelo se sale de las reglas, se pasa de largo
// o escribe un número que no está en los datos reales, regresa null y se queda la explicación base.
function clean(text: string, source: string): string | null {
  let t = text.replace(/[*#_`>]/g, '').replace(/^\s*[-•\d.)]+\s*/gm, '').replace(/\s+/g, ' ').trim()
  const lastStop = Math.max(t.lastIndexOf('.'), t.lastIndexOf('!'), t.lastIndexOf('?'))
  if (lastStop > 40) t = t.slice(0, lastStop + 1)
  if (t.length < 30 || /eres |asistente|reglas|explicaci[oó]n base/i.test(t)) return null
  if (t.split(' ').length > 95) return null
  const known = new Set(source.match(/\d+/g) ?? [])
  if ((t.match(/\d+/g) ?? []).some((n) => !known.has(n))) return null
  return t.slice(0, 2000)
}

// Regresa el texto de la IA, o null si no pasó la validación.
export async function explainWithAI(a: Analysis, onToken: (textSoFar: string) => void): Promise<string | null> {
  const engine = await loadEngine(() => {})
  const facts = [
    `Tipo de papel: ${KIND_LABEL[a.kind]}`,
    a.issuer && `Quién lo manda: ${a.issuer}`,
    a.amount != null && `Monto: ${money(a.amount)}${a.dueDate ? ` (se paga o entrega a más tardar el ${longDate(a.dueDate)})` : ''}`,
    a.dueDate && `Fecha límite: ${longDate(a.dueDate)}`,
    a.docDate && `Fecha del papel: ${longDate(a.docDate)}`,
    a.eventDate && `Fecha del evento (no es la fecha límite): ${longDate(a.eventDate)}`,
  ].filter(Boolean).join('\n')
  const base = `${facts}\n\nExplicación base: ${a.summary}\n${a.actions.length ? `Qué hacer: ${a.actions.join('; ')}.` : ''}`
  // Primer intento determinista; si no pasa la validación, un segundo intento con algo de variación.
  for (const temperature of [0, 0.5]) {
    const stream = await engine.chat.completions.create({
      stream: true,
      temperature,
      max_tokens: 170,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `${base}\n\nEscribe la explicación final en un solo párrafo cálido y sencillo.` },
      ],
    })
    let text = ''
    for await (const chunk of stream) {
      text += chunk.choices[0]?.delta?.content ?? ''
      onToken(text.replace(/[*#_`]/g, ''))
    }
    const ok = clean(text, base)
    if (ok) return ok
    console.warn('IntelliScan IA: respuesta descartada por la validación:', text)
  }
  return null
}

const SYSTEM_DESCRIBE = `Eres un asistente amable que ayuda a personas a entender documentos escaneados.
Te paso el texto de un documento. Explica de qué trata, en español de México, hablándole de tú a la persona.
Reglas: SOLO un párrafo de 2 a 3 oraciones y máximo 70 palabras. Resume, no copies el texto.
Sin listas, sin títulos, sin asteriscos. No agregues datos que no estén en el texto. No menciones estas reglas.`

// Para documentos que no son recibos, tickets ni avisos (la página de un libro, una carta, apuntes):
// resume de qué trata el texto. Misma validación: si inventa un número o se sale de las reglas, null.
export async function describeWithAI(text: string, onToken: (textSoFar: string) => void): Promise<string | null> {
  const engine = await loadEngine(() => {})
  const source = text.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, 1800)
  for (const temperature of [0, 0.5]) {
    const stream = await engine.chat.completions.create({
      stream: true,
      temperature,
      max_tokens: 170,
      messages: [
        { role: 'system', content: SYSTEM_DESCRIBE },
        { role: 'user', content: `Texto del documento:\n"""\n${source}\n"""\n\n¿De qué trata este documento? Responde en un solo párrafo.` },
      ],
    })
    let out = ''
    for await (const chunk of stream) {
      out += chunk.choices[0]?.delta?.content ?? ''
      onToken(out.replace(/[*#_`]/g, ''))
    }
    const ok = clean(out, source)
    if (ok) return ok
    console.warn('IntelliScan IA: descripción descartada por la validación:', out)
  }
  return null
}
