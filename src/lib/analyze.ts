// Motor de análisis en español: clasifica el papel, saca monto, fechas y quién lo manda,
// oculta datos sensibles y arma una explicación en palabras sencillas.
// Corre completo en el dispositivo, sin servidores ni costo.

export type Kind = 'servicio' | 'ticket' | 'escuela' | 'oficial' | 'salud' | 'otro'
export type Status = 'pendiente' | 'hecho' | 'info'

export interface Analysis {
  kind: Kind
  title: string
  issuer: string | null
  amount: number | null
  dueDate: string | null // AAAA-MM-DD
  docDate: string | null
  eventDate?: string | null // fecha de un evento (festival, junta), distinta a la fecha límite
  category: string | null
  summary: string
  actions: string[]
  status: Status
  excerpt: string
  confidence: number // 0 a 1
}

export const KIND_LABEL: Record<Kind, string> = {
  servicio: 'Recibo de servicio',
  ticket: 'Ticket de compra',
  escuela: 'Aviso escolar',
  oficial: 'Documento oficial o bancario',
  salud: 'Receta o indicación médica',
  otro: 'Otro documento',
}

const norm = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// ---------- Datos sensibles ----------

export function maskSensitive(text: string): string {
  return text
    .replace(/[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d/g, '[CURP oculta]')
    .replace(/\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b/g, '[RFC oculto]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[correo oculto]')
    .replace(/(?:\d[ -]?){10,}/g, (m) => {
      const digits = m.replace(/\D/g, '')
      return `[•••• ${digits.slice(-4)}]` + (/[ -]$/.test(m) ? ' ' : '')
    })
}

// ---------- Clasificación ----------

const KEYWORDS: Record<Exclude<Kind, 'otro'>, [string, number][]> = {
  servicio: [
    ['kwh', 4], ['energia electrica', 4], ['consumo', 2], ['medidor', 3], ['periodo facturado', 4],
    ['luz', 2], ['agua potable', 4], ['drenaje', 3], ['gas natural', 4], ['gas lp', 3], ['internet', 2],
    ['telefono', 1], ['servicio', 1], ['lectura actual', 4], ['lectura anterior', 4], ['tarifa', 2],
    ['cfe', 4], ['telmex', 4], ['izzi', 4], ['totalplay', 4], ['megacable', 4], ['naturgy', 4],
    ['recibo', 1], ['suministro', 3], ['no. de servicio', 4], ['numero de servicio', 4],
  ],
  ticket: [
    ['ticket', 3], ['subtotal', 3], ['iva', 1], ['cambio', 2], ['efectivo', 2], ['su pago', 1],
    ['gracias por su compra', 5], ['articulos', 2], ['cant', 1], ['caja', 1], ['cajero', 2],
    ['venta', 1], ['folio', 1], ['tarjeta', 1], ['precio', 1], ['descuento', 1], ['total', 1],
    ['oxxo', 4], ['walmart', 4], ['soriana', 4], ['chedraui', 4], ['bodega aurrera', 4],
    ['farmacia', 2], ['restaurante', 2], ['propina', 3], ['litros', 2], ['gasolina', 3],
  ],
  escuela: [
    ['escuela', 3], ['alumno', 3], ['alumna', 3], ['padres de familia', 5], ['padre de familia', 5],
    ['tutor', 2], ['maestra', 2], ['maestro', 2], ['grado', 1], ['grupo', 1], ['primaria', 4],
    ['secundaria', 4], ['preescolar', 4], ['kinder', 4], ['jardin de ninos', 4], ['junta', 2],
    ['uniforme', 3], ['colegiatura', 4], ['excursion', 3], ['festival', 2], ['ciclo escolar', 4],
    ['inscripcion', 2], ['salon', 1], ['direccion escolar', 4], ['circular', 3], ['estimados padres', 5],
  ],
  oficial: [
    ['sat', 2], ['imss', 4], ['issste', 4], ['infonavit', 4], ['gobierno', 3], ['secretaria', 2],
    ['municipio', 3], ['ayuntamiento', 4], ['oficio', 3], ['notificacion', 3], ['requerimiento', 4],
    ['multa', 3], ['predial', 4], ['tenencia', 4], ['tramite', 2], ['banco', 3], ['estado de cuenta', 4],
    ['credito', 2], ['tarjeta de credito', 4], ['pago minimo', 4], ['pago para no generar intereses', 5],
    ['saldo', 2], ['contribuyente', 4], ['administracion tributaria', 5], ['folio', 1], ['expediente', 3],
  ],
  salud: [
    ['receta', 4], ['medico', 3], ['dr.', 2], ['dra.', 2], ['paciente', 3], ['tomar', 2], ['cada', 1],
    ['horas', 1], ['mg', 2], ['tableta', 3], ['capsula', 3], ['dosis', 3], ['diagnostico', 3],
    ['consulta', 2], ['laboratorio', 2], ['cedula profesional', 4], ['via oral', 4], ['jarabe', 3],
  ],
}

function classify(n: string): { kind: Kind; confidence: number } {
  let best: Kind = 'otro'
  let bestScore = 0
  let total = 0
  for (const [kind, words] of Object.entries(KEYWORDS) as [Exclude<Kind, 'otro'>, [string, number][]][]) {
    let score = 0
    for (const [w, weight] of words) {
      const re = new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`)
      if (re.test(n)) score += weight
    }
    total += score
    if (score > bestScore) {
      bestScore = score
      best = kind
    }
  }
  if (bestScore < 3) return { kind: 'otro', confidence: 0.2 }
  return { kind: best, confidence: Math.min(0.95, bestScore / Math.max(total, 1) * 0.6 + bestScore / 20) }
}

// ---------- Montos ----------

const MONEY = /\$?\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2})\b/g

function parseMoney(s: string): number {
  return Number(s.replace(/,/g, ''))
}

function extractAmount(lines: string[], kind: Kind): number | null {
  const candidates: { value: number; score: number }[] = []
  lines.forEach((line, i) => {
    const n = norm(line)
    const nextLine = norm(lines[i + 1] ?? '')
    for (const m of line.matchAll(MONEY)) {
      const value = parseMoney(m[1])
      if (!Number.isFinite(value) || value <= 0 || value > 9_999_999) continue
      let score = m[0].includes('$') ? 1 : 0
      const ctx = n + ' ' + (/\d/.test(n) ? '' : nextLine)
      if (/total a pagar|importe a pagar|monto a pagar|pago total|total del recibo/.test(ctx)) score += 6
      else if (/pago para no generar intereses/.test(ctx)) score += 6
      else if (/pago minimo/.test(ctx)) score += 4
      else if (/subtotal/.test(ctx)) score += 0
      else if (/\btotal\b/.test(ctx)) score += 4
      if (/cuota|cooperacion|colegiatura|aportacion|costo/.test(ctx)) score += 4
      if (/importe|saldo|monto|pagar/.test(ctx)) score += 2
      // "Total $" sin monto legible y el número en el renglón de abajo (pasa mucho en tickets).
      const prev = norm(lines[i - 1] ?? '')
      const prevHasMoney = /\d[.,]\d{2}\b/.test(prev)
      if (!prevHasMoney && /\btotal\b/.test(prev) && !/subtotal/.test(prev)) score += 4
      // Renglón de números debajo del encabezado "IVA% Valor Neto IVA Importe": no es el total.
      if (!prevHasMoney && /\biva\b|valor neto/.test(prev)) score -= 3
      if (/cambio|efectivo|iva|descuento|ahorro/.test(ctx)) score -= 3
      candidates.push({ value, score })
    }
  })
  if (!candidates.length) return null
  candidates.sort((a, b) => b.score - a.score || b.value - a.value)
  if (candidates[0].score < 2 && kind !== 'ticket' && kind !== 'servicio') return null
  // Solo quedan números del IVA, cambio o descuentos: mejor dejar el monto vacío que poner uno equivocado.
  if (candidates[0].score < 0) return null
  return candidates[0].value
}

// ---------- Fechas ----------

const MONTHS: Record<string, number> = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4, may: 5, mayo: 5,
  jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9, septiembre: 9, set: 9,
  oct: 10, octubre: 10, nov: 11, noviembre: 11, dic: 12, diciembre: 12,
}

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCMonth() !== m - 1) return null
  return date.toISOString().slice(0, 10)
}

function findDates(line: string, fallbackYear: number): string[] {
  const n = norm(line)
  const out: string[] = []
  for (const m of n.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/g)) {
    const d = iso(+m[3], +m[2], +m[1])
    if (d) out.push(d)
  }
  for (const m of n.matchAll(/\b(\d{1,2})(?:\s+de)?[\s/.-]+([a-z]{3,10})\.?(?:[\s/.-]+(?:de(?:l)?\s+)?(\d{2,4}))?\b/g)) {
    const month = MONTHS[m[2]]
    if (!month) continue
    const d = iso(m[3] ? +m[3] : fallbackYear, month, +m[1])
    if (d) out.push(d)
  }
  return out
}

function extractDates(lines: string[], kind: Kind) {
  const year = new Date().getFullYear()
  let dueDate: string | null = null
  let docDate: string | null = null
  const all: string[] = []
  const keyDates: string[] = []
  let eventDate: string | null = null
  const DUE = /limite|vence|vencimiento|pagar antes|a mas tardar|antes del|fecha de pago|entregar|entrega|se llevara a cabo|el dia|cita|junta|reunion|festival|excursion|evento/
  lines.forEach((line, i) => {
    const n = norm(line)
    let dates = findDates(line, year)
    // Una fecha partida en dos renglones ("el día 18" / "de diciembre de 2026")
    if (DUE.test(n)) {
      const joined = findDates(line + ' ' + (lines[i + 1] ?? ''), year)
      if (joined.length > dates.length) dates = joined
    }
    if (!dates.length) return
    all.push(...dates)
    if (DUE.test(n)) {
      keyDates.push(dates[dates.length - 1])
      if (!eventDate && /se llevara a cabo|festival|junta|reunion|evento|excursion|cita/.test(n)) eventDate = dates[dates.length - 1]
    } else if (!docDate && /fecha|emision|expedicion|expedido|periodo/.test(n)) {
      docDate = dates[0]
    }
  })
  if (keyDates.length) dueDate = kind === 'servicio' || kind === 'oficial' ? keyDates[0] : [...keyDates].sort()[0]
  if (!docDate && all.length) docDate = all[0]
  if (!dueDate && (kind === 'escuela' || kind === 'salud')) {
    const today = new Date().toISOString().slice(0, 10)
    dueDate = all.filter((d) => d >= today).sort()[0] ?? null
  }
  if (kind === 'ticket') dueDate = null
  return { dueDate, docDate, eventDate: eventDate !== dueDate ? eventDate : null }
}

// ---------- Quién lo manda y categoría ----------

const ISSUERS: [RegExp, string][] = [
  [/\bcfe\b|comision federal de electricidad/, 'CFE'], [/telmex/, 'Telmex'], [/\bizzi\b/, 'izzi'],
  [/totalplay/, 'Totalplay'], [/megacable/, 'Megacable'], [/naturgy/, 'Naturgy'], [/\bsat\b|administracion tributaria/, 'SAT'],
  [/\bimss\b/, 'IMSS'], [/issste/, 'ISSSTE'], [/infonavit/, 'Infonavit'], [/oxxo/, 'OXXO'], [/walmart/, 'Walmart'],
  [/soriana/, 'Soriana'], [/chedraui/, 'Chedraui'], [/bodega aurrera/, 'Bodega Aurrera'], [/bbva/, 'BBVA'],
  [/banorte/, 'Banorte'], [/santander/, 'Santander'], [/banamex/, 'Banamex'], [/hsbc/, 'HSBC'], [/coppel/, 'Coppel'],
]

function extractIssuer(lines: string[], n: string): string | null {
  for (const [re, name] of ISSUERS) if (re.test(n)) return name
  // Razón social de una empresa ("SERVICIOS SHASA, S. DE R.L. DE C.V." → "Shasa").
  for (const line of lines.slice(0, 8)) {
    const m = line.match(/^[^\p{L}]*([\p{L}][\p{L}\s.&]{2,40}?)[\s,]+S\.?\s?(?:A|D[EÉ]\s?R\.?\s?L)\b/iu)
    if (!m) continue
    const name = m[1].replace(/^(servicios|comercializadora|operadora|grupo|tiendas|distribuidora|cadena comercial)\s+/i, '').replace(/[\s.]+$/, '')
    if (name.replace(/[^\p{L}]/gu, '').length >= 3) return name.replace(/\s+/g, ' ').replace(/\b(\p{L})(\p{L}*)/gu, (_, a: string, b: string) => a.toUpperCase() + b.toLowerCase())
  }
  for (const line of lines.slice(0, 4)) {
    const clean = line.replace(/[^\p{L}\s.&]/gu, '').trim()
    const letters = clean.replace(/[^\p{L}]/gu, '')
    if (letters.length >= 4 && letters.length <= 40 && clean === clean.toUpperCase() && !/TICKET|RECIBO|FACTURA|AVISO|CIRCULAR/.test(clean)) {
      return clean.replace(/\s+/g, ' ').replace(/\b(\p{L})(\p{L}*)/gu, (_, a: string, b: string) => a + b.toLowerCase())
    }
  }
  return null
}

function serviceName(n: string): string {
  if (/kwh|energia|electric|luz|cfe/.test(n)) return 'luz'
  if (/agua|drenaje/.test(n)) return 'agua'
  if (/\bgas\b/.test(n)) return 'gas'
  if (/internet|telmex|izzi|totalplay|megacable|telefono|cable/.test(n)) return 'internet o teléfono'
  return 'servicio'
}

function spendingCategory(n: string, kind: Kind): string | null {
  if (kind === 'servicio') return 'Servicios'
  if (kind === 'escuela') return 'Escuela'
  if (kind === 'salud') return 'Salud'
  if (kind !== 'ticket') return null
  if (/farmacia|medicamento|similares|del ahorro|benavides|guadalajara/.test(n)) return 'Salud'
  if (/gasolina|magna|premium|diesel|litros|pemex/.test(n)) return 'Transporte'
  if (/super|walmart|soriana|chedraui|aurrera|oxxo|abarrotes|7-eleven|mercado|frutas/.test(n)) return 'Súper y despensa'
  if (/restaurante|cafeteria|restaurant|comida|pizza|tacos|propina|mesero/.test(n)) return 'Comida fuera'
  if (/ropa|zapat|calzado|boutique/.test(n)) return 'Ropa'
  return 'Otros'
}

// ---------- Explicación ----------

export const money = (v: number) =>
  v.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })

export const longDate = (isoDate: string) =>
  new Date(isoDate + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

function lineActions(lines: string[], re: RegExp, max: number): string[] {
  const out: string[] = []
  for (const line of lines) {
    if (out.length >= max) break
    if (re.test(norm(line))) {
      const clean = line.replace(/\s+/g, ' ').trim().replace(/^[-•*·\d.)\s]+/, '')
      if (clean.length >= 6) out.push(clean.length > 90 ? clean.slice(0, 87) + '…' : clean)
    }
  }
  return out
}

function explain(kind: Kind, a: Pick<Analysis, 'issuer' | 'amount' | 'dueDate' | 'docDate'>, n: string, lines: string[], eventDate: string | null = null) {
  const amt = a.amount != null ? money(a.amount) : null
  const due = a.dueDate ? longDate(a.dueDate) : null
  const from = a.issuer ? ` de ${a.issuer}` : ''
  const parts: string[] = []
  const actions: string[] = []
  let title = KIND_LABEL[kind]

  switch (kind) {
    case 'servicio': {
      const svc = serviceName(n)
      title = `Recibo de ${svc}${from}`
      parts.push(`Es un recibo de ${svc}${from}.`)
      if (amt) parts.push(`El total a pagar es ${amt}.`)
      if (due) parts.push(`Tienes que pagarlo a más tardar el ${due} para evitar recargos o un corte del servicio.`)
      if (amt || due) actions.push(`Pagar ${amt ?? 'el recibo'}${due ? ` antes del ${due}` : ''}`)
      actions.push('Guardar el comprobante cuando pagues')
      break
    }
    case 'ticket': {
      title = `Compra${from || ''}`
      parts.push(`Es un ticket de compra${from}.`)
      if (amt) parts.push(`Gastaste ${amt}${a.docDate ? ` el ${longDate(a.docDate)}` : ''}.`)
      parts.push('Lo agregué a tus gastos del mes. No tienes que hacer nada más.')
      actions.push('Conservar el ticket si quieres pedir factura o hacer un cambio')
      break
    }
    case 'escuela': {
      title = 'Aviso de la escuela'
      parts.push('Es un aviso de la escuela para madres, padres o tutores.')
      if (eventDate) parts.push(`El evento es el ${longDate(eventDate)}.`)
      if (due) parts.push(eventDate ? `Lo primero que vence es el ${due}.` : `La fecha importante es el ${due}.`)
      if (amt) parts.push(`Piden una cuota de ${amt}.`)
      actions.push(...lineActions(lines.filter((l) => !/llevara a cabo|les informamos|agradecemos/.test(norm(l))), /llevar|traer|enviar|entregar|firmar|presentarse|asistir|uniforme|material|pagar|cooperacion/, 5))
      if (!actions.length) actions.push('Leer el aviso completo y anotar la fecha en tu calendario')
      break
    }
    case 'oficial': {
      const bank = /banco|estado de cuenta|tarjeta de credito|credito/.test(n)
      title = bank ? `Estado de cuenta${from}` : `Documento oficial${from}`
      parts.push(bank ? `Es un estado de cuenta o aviso de tu banco${from}.` : `Parece un documento oficial${from}.`)
      if (/multa|infraccion/.test(n)) parts.push('Menciona una multa o infracción.')
      if (/requerimiento|notificacion/.test(n)) parts.push('Es una notificación: te piden atender algo dentro de un plazo.')
      if (amt) parts.push(bank ? `El pago que te piden es de ${amt}.` : `Menciona un monto de ${amt}.`)
      if (due) parts.push(`La fecha límite es el ${due}.`)
      if (amt || due) actions.push(`${amt ? `Pagar ${amt}` : 'Atenderlo'}${due ? ` antes del ${due}` : ''}`)
      actions.push('Si algo no está claro, llama al número que viene en el documento o acude a la oficina')
      break
    }
    case 'salud': {
      title = 'Receta o indicación médica'
      parts.push('Parece una receta o una indicación médica.')
      if (due) parts.push(`Hay una fecha importante: el ${due}.`)
      actions.push(...lineActions(lines, /tomar|aplicar|cada \d|horas|dias|tableta|capsula|gotas|ml\b|mg\b/, 4))
      parts.push('Sigue siempre las indicaciones de tu médico.')
      break
    }
    default: {
      const d = describeLines(lines, n, a)
      title = d.title
      parts.push(d.summary)
      actions.push(...d.actions)
    }
  }
  return { title: title.slice(0, 120), summary: parts.join(' '), actions: actions.slice(0, 6) }
}

// ---------- Punto de entrada ----------

export function analyzeText(raw: string): Analysis {
  const masked = maskSensitive(raw)
  const lines = masked.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const n = norm(masked)
  const { kind, confidence } = classify(n)
  const amount = extractAmount(lines, kind)
  const { dueDate, docDate, eventDate } = extractDates(lines, kind)
  const issuer = extractIssuer(lines, n)
  const { title, summary, actions } = explain(kind, { issuer, amount, dueDate, docDate }, n, lines, eventDate)
  const status: Status = kind === 'ticket' ? 'info' : dueDate || amount ? 'pendiente' : 'info'
  return {
    kind, title, issuer, amount, dueDate, docDate, eventDate,
    category: spendingCategory(n, kind),
    summary, actions, status,
    excerpt: lines.join('\n').slice(0, 3000),
    confidence,
  }
}

// Vuelve a escribir la explicación cuando la persona corrige el tipo, monto o fecha.
export function rebuildSummary(a: Analysis): Analysis {
  const n = norm(a.excerpt)
  const lines = a.excerpt.split('\n')
  const { title, summary, actions } = explain(a.kind, a, n, lines)
  return { ...a, title, summary, actions, category: spendingCategory(n, a.kind), status: a.kind === 'ticket' ? 'info' : a.dueDate || a.amount ? 'pendiente' : 'info' }
}

// ---------- Descripción de cualquier documento (servicio Digitalizar) ----------

// Para papeles que el motor reconoce (recibos, tickets, avisos…) usa su explicación de siempre.
// Para todo lo demás (la página de un libro, una carta, apuntes) describe el texto en sí.
export function describeDocument(raw: string, a: Analysis): Pick<Analysis, 'title' | 'summary' | 'actions'> {
  if (a.kind !== 'otro') return { title: a.title, summary: a.summary, actions: a.actions }
  const text = maskSensitive(raw)
  return describeLines(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), norm(text), a)
}

// Describe un texto que no es un papel conocido. La usan los dos servicios: Digitalizar (con el
// texto completo) y Entender un papel (con el extracto), para no decir solo "no sé qué es".
function describeLines(lines: string[], n: string, a: Pick<Analysis, 'issuer' | 'amount' | 'dueDate'>) {
  const words = lines.join(' ').match(/\p{L}+/gu)?.length ?? 0
  const dialog = lines.filter((l) => /^[—–]\s*\S/.test(l)).length // raya de diálogo, no guion de lista
  const listItems = lines.filter((l) => /^(\d{1,2}[.)]|[•·*●▪-])\s+\S/.test(l)).length
  const pageAt = (l: string | undefined) => (l && /^\d{1,4}$/.test(l) ? l : null)
  const page = pageAt(lines[lines.length - 1]) ?? pageAt(lines[0])

  let title: string
  let what: string
  if (/(^|\n)\s*(estimad[oa]s?|querid[oa]s?|a quien corresponda)\b/.test(n) || /\b(atentamente|saludos cordiales|sin mas por el momento)\b/.test(n)) {
    title = 'Carta'
    what = 'Parece una carta.'
  } else if (lines.length >= 4 && listItems >= lines.length / 2) {
    title = 'Lista'
    what = 'Parece una lista.'
  } else if (dialog >= 2) {
    title = page ? `Página ${page} de un libro o relato` : 'Página de un libro o relato'
    what = 'Parece la página de un libro o de un relato, con diálogos entre personajes.'
  } else if (words > 80) {
    title = page ? `Página ${page} de un texto` : 'Documento de texto'
    what = 'Es un texto corrido, como la página de un libro, un artículo o unos apuntes.'
  } else {
    title = a.issuer ? `Documento de ${a.issuer}` : 'Documento de texto'
    what = 'Es un texto corto.'
  }

  const parts = [what]
  const approx = words >= 30 ? Math.round(words / 10) * 10 : words
  parts.push(`Tiene ${words >= 30 ? 'unas ' : ''}${approx} ${approx === 1 ? 'palabra' : 'palabras'}.`)
  if (page) parts.push(`Trae el número de página ${page}.`)
  // Empieza en el primer renglón con texto de verdad (salta basura del borde de la foto).
  const first = lines.findIndex((l) => (l.match(/\p{L}{2,}/gu)?.length ?? 0) >= 3)
  const opening = lines.slice(Math.max(0, first)).filter((l) => l !== page).join(' ').replace(/^[^\p{L}\p{N}¿¡«"]+/u, '').split(/\s+/).slice(0, 10).join(' ')
  if (opening) parts.push(`Empieza así: «${opening.replace(/[.,;:]$/, '')}…».`)
  if (a.amount != null) parts.push(`Aparece un monto de ${money(a.amount)}.`)
  if (a.dueDate) parts.push(`Aparece la fecha ${longDate(a.dueDate)}.`)

  return {
    title: title.slice(0, 120),
    summary: parts.join(' '),
    actions: ['Revisa el texto y corrige lo que el lector haya confundido', 'Descárgalo en Word o PDF, o compártelo'],
  }
}
