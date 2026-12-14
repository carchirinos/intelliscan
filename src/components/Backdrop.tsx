import { GraduationCap, Receipt, Zap } from 'lucide-react'

// Fondo animado tipo video (luces de aurora + grano), hecho con CSS: pesa casi nada y cuesta $0.
export function Aurora({ className = '' }: { className?: string }) {
  return (
    <div className={`grain pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <div className="aurora-a absolute -left-1/4 -top-1/3 size-[70vmax] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.55),transparent_60%)] blur-2xl" />
      <div className="aurora-b absolute -bottom-1/3 -right-1/4 size-[65vmax] rounded-full bg-[radial-gradient(circle,rgba(168,85,247,0.5),transparent_60%)] blur-2xl" />
      <div className="aurora-c absolute left-1/3 top-1/4 size-[45vmax] rounded-full bg-[radial-gradient(circle,rgba(236,72,153,0.28),transparent_60%)] blur-3xl" />
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,transparent,rgba(30,27,75,0.35))]" />
    </div>
  )
}

function PaperCard({ icon: Icon, tint, lines, className, rotate, delay }: { icon: typeof Zap; tint: string; lines: number[]; className: string; rotate: string; delay: string }) {
  return (
    <div className={`float absolute w-44 rounded-2xl bg-white/95 p-4 shadow-2xl shadow-black/30 ring-1 ring-white/50 ${className}`} style={{ ['--r' as string]: rotate, animationDelay: delay }}>
      <div className="mb-3 flex items-center gap-2">
        <span className={`grid size-8 place-items-center rounded-xl ${tint}`}><Icon className="size-4" /></span>
        <span className="h-2.5 w-16 rounded-full bg-slate-200" />
      </div>
      {lines.map((w, i) => <span key={i} className="mb-2 block h-2 rounded-full bg-slate-100" style={{ width: `${w}%` }} />)}
      <div className="mt-3 flex justify-between"><span className="h-2.5 w-10 rounded-full bg-slate-200" /><span className="h-2.5 w-14 rounded-full bg-brand-200" /></div>
    </div>
  )
}

// Ilustración animada: papeles flotando mientras un haz los "escanea".
export function FloatingPapers() {
  return (
    <div className="relative mx-auto mt-10 hidden h-72 max-w-md lg:block" aria-hidden="true">
      <PaperCard icon={Zap} tint="bg-amber-100 text-amber-700" lines={[90, 70, 80]} className="left-0 top-8" rotate="-8deg" delay="0s" />
      <PaperCard icon={Receipt} tint="bg-emerald-100 text-emerald-700" lines={[60, 85, 50]} className="left-36 top-0 z-10" rotate="3deg" delay="-2s" />
      <PaperCard icon={GraduationCap} tint="bg-sky-100 text-sky-700" lines={[80, 65, 75]} className="right-0 top-16" rotate="9deg" delay="-4s" />
      <div className="absolute inset-x-0 top-0 h-full overflow-hidden rounded-3xl">
        <div className="beam h-6 w-full bg-gradient-to-b from-transparent via-amber-200/70 to-transparent blur-sm" />
      </div>
    </div>
  )
}

// Encabezado animado de la pantalla principal.
export function HeroBanner({ name, pending }: { name: string; pending: number }) {
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
  return (
    <section className="relative mb-6 overflow-hidden rounded-[2rem] bg-brand-900 px-6 py-8 text-white shadow-xl shadow-brand-900/20 sm:px-10 sm:py-10">
      <Aurora />
      <div className="relative">
        <p className="text-sm font-semibold text-indigo-200">{greet}{name ? `, ${name}` : ''} 👋</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
          Entiende cualquier papel{' '}
          <span className="shimmer-text bg-gradient-to-r from-amber-200 via-pink-200 to-amber-200 bg-clip-text text-transparent">en segundos</span>
        </h1>
        <p className="mt-2 max-w-lg text-indigo-100/90">
          {pending > 0 ? `Tienes ${pending} ${pending === 1 ? 'pendiente' : 'pendientes'} por atender. ` : ''}Escanea un recibo, ticket, aviso o carta y te digo qué hacer, o digitaliza cualquier documento a Word o PDF.
        </p>
      </div>
    </section>
  )
}
