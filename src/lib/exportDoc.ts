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

export type Layout = 'parrafos' | 'renglones'

// ¿Es texto corrido (libro, carta, artículo) o un papel donde cada renglón importa (ticket, recibo)?
export function guessLayout(raw: string): Layout {
  const lines = cleanScannedText(raw).split('\n').filter(Boolean)
  if (lines.length < 4) return 'renglones'
  const lens = lines.map((l) => l.length).sort((x, y) => x - y)
  const median = lens[lens.length >> 1]
  const money = lines.filter((l) => /\$\s?\d|\d[.,]\d{2}\b/.test(l)).length
  return median >= 35 && money / lines.length < 0.2 ? 'parrafos' : 'renglones'
}

const ENDS_SENTENCE = /[.!?…:»"”)]$/
const letters = (l: string) => l.match(/\p{L}/gu)?.length ?? 0
const isPageNumber = (l: string) => /^\d{1,4}$/.test(l)

// Une los renglones impresos en párrafos: quita los guiones de corte de palabra ("re- / fugio"),
// ignora las líneas en blanco que mete el OCR a la mitad de un párrafo (página curva) y respeta
// diálogos, listas, títulos en mayúsculas, renglones que terminan en ":" y renglones cortos
// (que casi siempre cierran un párrafo, como "Atentamente").
export function reflowParagraphs(raw: string): string {
  const lines = cleanScannedText(raw).split('\n')
  const junk = (l: string | undefined) => l !== undefined && (l === '' || (!isPageNumber(l) && letters(l) < 3))
  while (junk(lines[0])) lines.shift()
  while (junk(lines[lines.length - 1])) lines.pop()
  const full = lines.filter(Boolean).map((l) => l.length).sort((x, y) => x - y)
  const wide = full[Math.floor(full.length * 0.9)] ?? 0
  const isList = (l: string) => /^(\d{1,2}[.)]|[•·*●▪-])\s+\S/.test(l)
  const isUpper = (l: string) => letters(l) >= 3 && l === l.toUpperCase()
  const opensSentence = (l: string) => /^[\p{Lu}¿¡«"“\d]/u.test(l)

  const paras: string[] = []
  let cur = ''
  let prev = ''
  let gap = false
  for (const line of lines) {
    if (!line) { gap = true; continue }
    if (isPageNumber(line)) {
      if (cur) paras.push(cur)
      paras.push(line)
      cur = ''
      prev = ''
      gap = false
      continue
    }
    const dialog = /^[—–]/.test(line)
    const newParagraph = !cur
      || isList(line)
      || (isList(prev) && opensSentence(line))
      || /:$/.test(prev)
      || (isUpper(prev) !== isUpper(line) && letters(line) >= 3)
      || (dialog && (!/^[—–]\s*\p{Ll}/u.test(line) || ENDS_SENTENCE.test(cur)))
      || (opensSentence(line) && prev.length < wide * 0.6 && !(isUpper(prev) && isUpper(line)))
      || (gap && ENDS_SENTENCE.test(cur) && opensSentence(line))
    if (newParagraph) {
      if (cur) paras.push(cur)
      cur = line
    } else if (/\p{L}[-‐¬]$/u.test(cur) && /^\p{Ll}/u.test(line)) {
      cur = cur.slice(0, -1) + line
    } else {
      cur += ' ' + line
    }
    prev = line
    gap = false
  }
  if (cur) paras.push(cur)
  return paras.map((p) => p.replace(/^[^\p{L}\p{N}¿¡«"“—–-]+/u, '')).filter(Boolean).join('\n\n')
}

export function textForLayout(raw: string, layout: Layout): string {
  return layout === 'parrafos' ? reflowParagraphs(raw) : cleanScannedText(raw)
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

// Las fuentes estándar del PDF usan la codificación WinAnsi: acentos, ñ, ¿ ¡, la raya de diálogo (—),
// comillas “ ” ‘ ’ « », puntos suspensivos y € sí entran. Lo demás se cambia por su equivalente simple.
const WIN_ANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ'
function pdfSafe(text: string): string {
  return text
    .replace(/[′]/g, "'")
    .replace(/[″]/g, '"')
    .replace(/[‐‑−]/g, '-')
    .replace(/[●▪]/g, '•')
    .replace(/[\s\S]/g, (ch) => (ch === '\n' || (ch >= ' ' && ch <= '~') || (ch >= '\u00a0' && ch <= '\u00ff') || WIN_ANSI_EXTRA.includes(ch) ? ch : ''))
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
