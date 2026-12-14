// Prueba el OCR y el motor de análisis con los papeles de ejemplo (node scripts/check-analyzer.mjs)
import { createWorker } from 'tesseract.js'
import { analyzeText } from '../src/lib/analyze.ts'
const files = ['recibo-luz', 'ticket-super', 'aviso-escuela']
const worker = await createWorker('spa', 1)
for (const f of files) {
  const { data } = await worker.recognize(`public/ejemplos/${f}.png`)
  const a = analyzeText(data.text)
  console.log(`\n=== ${f}`)
  console.log(JSON.stringify({ kind: a.kind, title: a.title, issuer: a.issuer, amount: a.amount, dueDate: a.dueDate, docDate: a.docDate, category: a.category, status: a.status, confidence: +a.confidence.toFixed(2) }))
  console.log('RESUMEN:', a.summary)
  console.log('ACCIONES:', a.actions)
  console.log('EXTRACTO:', a.excerpt.split('\n').slice(0, 5).join(' | '))
}
await worker.terminate()
