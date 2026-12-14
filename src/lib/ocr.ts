// OCR en el dispositivo con Tesseract (red neuronal LSTM entrenada para español).
// La foto se procesa en el navegador y nunca se sube a ningún servidor.
import { createWorker, OEM } from 'tesseract.js'

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
// Tamaño al que se lleva la foto (lado largo). Se amplía si es chica: la letra de libro o de ticket
// necesita unos 20 px de alto para que el OCR la lea bien. Elegido con pruebas en fotos reales.
const TARGET_SIDE = 2000
// Si la primera lectura sale dudosa (confianza < 85), se lee otra vez con la foto un poco suavizada:
// así los puntitos de un ticket térmico se juntan en letras completas. Se queda la lectura más segura.
// En un ticket real subió de ~68% a ~74% de palabras y el total salió bien; en un libro no se activa.
const RETRY_BELOW = 85
const SOFTEN_PX = 1.5

// ¿El texto dice "Total" con un monto legible en ese renglón o en el siguiente?
function totalIsReadable(text: string): boolean {
  const lines = text.split('\n')
  return lines.some((l, i) => /\btotal\b/i.test(l) && !/subtotal/i.test(l) && /\d[.,]\d{2}\b/.test(l + ' ' + (lines[i + 1] ?? '')))
}

function saysTotal(text: string): boolean {
  return text.split('\n').some((l) => /\btotal\b/i.test(l) && !/subtotal/i.test(l))
}

export function validateImage(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'Ese archivo no es una imagen. Usa una foto (JPG, PNG o HEIC).'
  if (file.size > MAX_IMAGE_BYTES) return 'La foto pesa más de 15 MB. Toma otra o usa una más ligera.'
  return null
}

// Binarización local (método de Sauvola): decide qué es letra y qué es fondo zona por zona,
// así una sombra, un papel grisáceo o una página curva no confunden al OCR.
// En una foto real de un libro subió el acierto de ~20% a ~97% de las palabras.
function binarize(d: Uint8ClampedArray, w: number, h: number) {
  const gray = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  const W = w + 1
  const sum = new Uint32Array(W * (h + 1)) // sumas acumuladas (imagen integral)
  const sq = new Float64Array(W * (h + 1)) // y de los cuadrados, para la desviación estándar
  for (let y = 0; y < h; y++) {
    let rs = 0, rq = 0
    for (let x = 0; x < w; x++) {
      const v = gray[y * w + x]
      rs += v
      rq += v * v
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + rs
      sq[(y + 1) * W + x + 1] = sq[y * W + x + 1] + rq
    }
  }
  const r = Math.max(7, Math.round(w / 25)) >> 1
  const k = 0.2
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const n = (x1 - x0) * (y1 - y0)
      const s = sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]
      const q = sq[y1 * W + x1] - sq[y0 * W + x1] - sq[y1 * W + x0] + sq[y0 * W + x0]
      const mean = s / n
      const sd = Math.sqrt(Math.max(0, q / n - mean * mean))
      const v = gray[y * w + x] > mean * (1 + k * (sd / 128 - 1)) ? 255 : 0
      const i = (y * w + x) * 4
      d[i] = d[i + 1] = d[i + 2] = v
    }
  }
}

async function prepare(file: Blob, soften = 0): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = TARGET_SIDE / Math.max(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  if (soften) ctx.filter = `blur(${soften}px)`
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  ctx.filter = 'none'
  bitmap.close()
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  binarize(img.data, canvas.width, canvas.height)
  ctx.putImageData(img, 0, 0)
  return canvas
}

export async function readText(file: Blob, onProgress: (pct: number, label: string) => void): Promise<string> {
  onProgress(3, 'Preparando la foto…')
  const canvas = await prepare(file)
  onProgress(8, 'Cargando el lector de texto…')
  let retry = false
  const worker = await createWorker('spa', OEM.LSTM_ONLY, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onProgress(20 + Math.round(m.progress * 78), retry ? 'Leyendo otra vez con más cuidado…' : 'Leyendo el papel…')
      }
      else if (m.status.includes('loading')) onProgress(8 + Math.round(m.progress * 12), 'Cargando el lector de texto…')
    },
  })
  try {
    let { data } = await worker.recognize(canvas)
    // También se relee un ticket o recibo cuyo total salió ilegible, aunque la confianza general sea alta.
    if (data.confidence < RETRY_BELOW || (saysTotal(data.text) && !totalIsReadable(data.text))) {
      retry = true
      const second = (await worker.recognize(await prepare(file, SOFTEN_PX))).data
      const a = totalIsReadable(data.text), b = totalIsReadable(second.text)
      if (b && !a) data = second
      else if (a === b && second.confidence > data.confidence) data = second
    }
    onProgress(100, 'Listo')
    return data.text
  } finally {
    await worker.terminate()
  }
}
