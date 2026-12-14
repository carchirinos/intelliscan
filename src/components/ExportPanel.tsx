import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlignLeft, Download, FileDown, FileText, List, Loader2, Maximize2, Minimize2, PencilLine, RotateCcw, Share2 } from 'lucide-react'
import { buildFile, canShareAtAll, canShareFile, downloadFile, guessLayout, preloadExportLibs, textForLayout, type DocFormat, type Layout } from '../lib/exportDoc'

// Revisa y corrige el texto leído, y lo convierte en un Word o PDF para descargar o compartir
// (Google Drive, WhatsApp, correo). Se usa en "Entender un papel" y en "Digitalizar".
export function ExportPanel({ rawText, title, startOpen = false, large = false }: { rawText: string; title: string; startOpen?: boolean; large?: boolean }) {
  // Texto corrido (libro, carta) se acomoda en párrafos; tickets y recibos, renglón por renglón.
  const [layout, setLayout] = useState<Layout>(() => guessLayout(rawText))
  const original = textForLayout(rawText, layout)
  const [reviewing, setReviewing] = useState(startOpen)
  const [docText, setDocText] = useState(original)
  const [fullscreen, setFullscreen] = useState(false)
  const [format, setFormat] = useState<DocFormat>('pdf')
  const [exporting, setExporting] = useState<'' | 'download' | 'share'>('')
  const [pendingShare, setPendingShare] = useState<File | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [canShare] = useState(canShareAtAll)

  useEffect(() => { if (startOpen) preloadExportLibs() }, [startOpen])

  // En pantalla completa la página de atrás no se desplaza, y Escape la cierra.
  useEffect(() => {
    if (!fullscreen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFullscreen(false) }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = previous; window.removeEventListener('keydown', onKey) }
  }, [fullscreen])

  function changeLayout(next: Layout) {
    if (next === layout) return
    if (docText !== original && !confirm('Al cambiar el acomodo se pierden las correcciones que hiciste. ¿Cambiar de todos modos?')) return
    setLayout(next)
    setDocText(textForLayout(rawText, next))
    setPendingShare(null)
  }

  const editor = (
    <textarea id="doc-text" aria-label="Texto del documento" spellCheck lang="es" value={docText}
      onChange={(e) => { setDocText(e.target.value); setPendingShare(null) }}
      className={fullscreen
        ? 'field min-h-0 flex-1 resize-none bg-white font-sans text-base leading-relaxed ring-slate-200'
        : `field mt-3 resize-y bg-white font-sans text-base leading-relaxed ring-slate-200 ${large ? 'min-h-[60vh]' : 'min-h-64'}`}
      rows={large ? 20 : 12} />
  )

  function makeFile() {
    return buildFile(format, docText, title)
  }

  function reset() {
    setError('')
    setNotice('')
    setPendingShare(null)
  }

  async function downloadDoc() {
    reset()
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
    reset()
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

  return (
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
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <div className="flex flex-1 gap-1 rounded-2xl bg-white p-1 ring-1 ring-slate-200" role="group" aria-label="Acomodo del texto">
              {([['parrafos', 'Párrafos', AlignLeft], ['renglones', 'Renglones de la foto', List]] as const).map(([id, label, Icon]) => (
                <button key={id} aria-pressed={layout === id} onClick={() => changeLayout(id)}
                  className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-semibold transition ${layout === id ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200' : 'text-slate-500 hover:text-slate-800'}`}>
                  <Icon className="size-4" /> {label}
                </button>
              ))}
            </div>
            <button className="btn-ghost px-3 py-2 text-xs" onClick={() => setFullscreen(true)} aria-label="Ver el texto en pantalla completa">
              <Maximize2 className="size-4" /> Pantalla completa
            </button>
          </div>
          {fullscreen ? (
            <p className="mt-3 rounded-2xl bg-white px-4 py-3 text-xs text-slate-500 ring-1 ring-slate-200">Estás editando el texto en pantalla completa.</p>
          ) : editor}
          {fullscreen && createPortal(
            <div className="fixed inset-0 z-50 flex flex-col gap-3 bg-slate-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-6" role="dialog" aria-modal="true" aria-label="Texto del documento en pantalla completa">
              <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 truncate text-sm font-bold text-slate-900">{title}</p>
                <button className="btn-primary px-4 py-2 text-sm" onClick={() => setFullscreen(false)}>
                  <Minimize2 className="size-4" /> Listo
                </button>
              </div>
              <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col">{editor}</div>
            </div>,
            document.body,
          )}
          {docText !== original && (
            <button className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800" onClick={() => { setDocText(original); setPendingShare(null) }}>
              <RotateCcw className="size-3.5" /> Volver al texto original
            </button>
          )}
          <div className="mt-3 flex gap-1 rounded-2xl bg-white p-1 ring-1 ring-slate-200" role="group" aria-label="Formato del archivo">
            {(['word', 'pdf'] as const).map((f) => (
              <button key={f} aria-pressed={format === f} onClick={() => { setFormat(f); reset() }}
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
          {error && <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-xs font-medium text-red-700" role="alert">{error}</p>}
        </>
      )}
    </div>
  )
}
