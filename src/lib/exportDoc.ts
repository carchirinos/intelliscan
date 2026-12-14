// Convierte el texto escaneado en un archivo Word (.docx) o PDF, creado en el propio dispositivo.
// El archivo lleva solo el texto que se leyó del papel; no se sube nada a internet.
// Las librerías se cargan solo cuando la persona descarga, para no hacer más lenta la app.

// Limpia el texto del OCR: quita espacios sobrantes y deja como máximo una línea en blanco seguida.
export function cleanScannedText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function fileName(title: string, ext: string): string {
  const base = title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w -]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Documento'
  return `IntelliScan - ${base}.${ext}`
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function buildWord(text: string, title: string): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun } = await import('docx')
  const doc = new Document({
    creator: 'IntelliScan',
    title,
    styles: { default: { document: { run: { font: 'Calibri', size: 24 } } } },
    sections: [{
      children: cleanScannedText(text).split('\n').map((line) => new Paragraph({ children: [new TextRun(line)], spacing: { after: 80 } })),
    }],
  })
  return Packer.toBlob(doc)
}

// Las fuentes estándar del PDF solo traen caracteres latinos (acentos, ñ, ¿ y ¡ sí entran);
// lo demás se cambia por su equivalente simple para que no salgan símbolos raros.
function pdfSafe(text: string): string {
  return text
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[•·●▪]/g, '-')
    .replace(/€/g, 'EUR')
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, '')
}

export async function buildPdf(text: string, title: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' })
  pdf.setProperties({ title, creator: 'IntelliScan' })
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(12)
  const margin = 60
  const width = pdf.internal.pageSize.getWidth() - margin * 2
  const bottom = pdf.internal.pageSize.getHeight() - margin
  const lineHeight = 17
  let y = margin
  for (const line of pdfSafe(cleanScannedText(text)).split('\n')) {
    const wrapped: string[] = line ? pdf.splitTextToSize(line, width) : ['']
    for (const part of wrapped) {
      if (y > bottom) { pdf.addPage(); y = margin }
      pdf.text(part, margin, y)
      y += lineHeight
    }
  }
  return pdf.output('blob')
}

export type DocFormat = 'word' | 'pdf'

const MIME: Record<DocFormat, string> = {
  word: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
}

export async function buildFile(format: DocFormat, text: string, title: string): Promise<File> {
  const blob = format === 'word' ? await buildWord(text, title) : await buildPdf(text, title)
  return new File([blob], fileName(title, format === 'word' ? 'docx' : 'pdf'), { type: MIME[format] })
}

export function downloadFile(file: File) {
  download(file, file.name)
}

// Compartir abre el menú del sistema (Google Drive, WhatsApp, correo…). Chrome en Android
// solo deja compartir algunos tipos de archivo (PDF sí, Word no); por eso se revisa cada archivo.
export function canShareAtAll(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
}

export function canShareFile(file: File): boolean {
  try {
    return canShareAtAll() && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

// Descarga las librerías mientras la persona revisa el texto, para que el archivo salga al instante.
export function preloadExportLibs() {
  void import('docx').catch(() => {})
  void import('jspdf').catch(() => {})
}
