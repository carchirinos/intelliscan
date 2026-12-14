// OCR en el dispositivo con Tesseract (red neuronal LSTM entrenada para español).
// La foto se procesa en el navegador y nunca se sube a ningún servidor.
import { createWorker, OEM } from 'tesseract.js'

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_SIDE = 1800

export function validateImage(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'Ese archivo no es una imagen. Usa una foto (JPG, PNG o HEIC).'
  if (file.size > MAX_IMAGE_BYTES) return 'La foto pesa más de 15 MB. Toma otra o usa una más ligera.'
  return null
}

// Reduce el tamaño, pasa a escala de grises y sube el contraste: OCR más rápido y preciso.
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    const c = Math.max(0, Math.min(255, (g - 128) * 1.35 + 128))
    d[i] = d[i + 1] = d[i + 2] = c
  }
  ctx.putImageData(img, 0, 0)
  return canvas
}

export async function readText(file: Blob, onProgress: (pct: number, label: string) => void): Promise<string> {
  onProgress(3, 'Preparando la foto…')
  const canvas = await prepare(file)
  onProgress(8, 'Cargando el lector de texto…')
  const worker = await createWorker('spa', OEM.LSTM_ONLY, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(20 + Math.round(m.progress * 78), 'Leyendo el papel…')
      else if (m.status.includes('loading')) onProgress(8 + Math.round(m.progress * 12), 'Cargando el lector de texto…')
    },
  })
  try {
    const { data } = await worker.recognize(canvas)
    onProgress(100, 'Listo')
    return data.text
  } finally {
    await worker.terminate()
  }
}
