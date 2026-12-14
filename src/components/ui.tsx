import { Building2, FileQuestion, GraduationCap, HeartPulse, Receipt, Zap, type LucideIcon } from 'lucide-react'
import type { Kind } from '../lib/analyze'

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill="url(#lg)" />
      <path d="M22 16h14l8 8v22a3 3 0 0 1-3 3H22a3 3 0 0 1-3-3V19a3 3 0 0 1 3-3z" fill="#fff" opacity=".95" />
      <path d="M36 16v6a2 2 0 0 0 2 2h6" fill="#c7d2fe" />
      <rect x="24" y="29" width="15" height="3" rx="1.5" fill="#a5b4fc" />
      <rect x="24" y="35" width="11" height="3" rx="1.5" fill="#a5b4fc" />
      <path d="M13 26v-6a4 4 0 0 1 4-4h2M51 26v-6a4 4 0 0 0-4-4h-1M13 40v6a4 4 0 0 0 4 4h2M51 40v6a4 4 0 0 1-4 4h-1" stroke="#fde68a" strokeWidth="3.2" strokeLinecap="round" fill="none" />
    </svg>
  )
}

export const KIND_STYLE: Record<Kind, { icon: LucideIcon; chip: string; dot: string }> = {
  servicio: { icon: Zap, chip: 'bg-amber-100 text-amber-800', dot: 'bg-amber-500' },
  ticket: { icon: Receipt, chip: 'bg-emerald-100 text-emerald-800', dot: 'bg-emerald-500' },
  escuela: { icon: GraduationCap, chip: 'bg-sky-100 text-sky-800', dot: 'bg-sky-500' },
  oficial: { icon: Building2, chip: 'bg-violet-100 text-violet-800', dot: 'bg-violet-500' },
  salud: { icon: HeartPulse, chip: 'bg-rose-100 text-rose-800', dot: 'bg-rose-500' },
  otro: { icon: FileQuestion, chip: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
}

export function KindIcon({ kind, className = '' }: { kind: Kind; className?: string }) {
  const { icon: Icon, chip } = KIND_STYLE[kind]
  return (
    <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${chip} ${className}`}>
      <Icon className="size-5" strokeWidth={2.2} />
    </span>
  )
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="w-full" role="status" aria-live="polite">
      <div className="mb-2 flex justify-between text-sm font-medium text-slate-600">
        <span>{label}</span>
        <span className="tabular-nums">{value}%</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-violet-500 transition-[width] duration-300" style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

export function daysUntil(isoDate: string): number {
  const today = new Date()
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((Date.parse(isoDate + 'T00:00:00Z') - t) / 86_400_000)
}

export function DueBadge({ date, done }: { date: string; done?: boolean }) {
  if (done) return <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">Hecho</span>
  const d = daysUntil(date)
  const [text, cls] =
    d < 0 ? [`Venció hace ${-d} ${d === -1 ? 'día' : 'días'}`, 'bg-red-100 text-red-700']
    : d === 0 ? ['Vence hoy', 'bg-red-100 text-red-700']
    : d === 1 ? ['Vence mañana', 'bg-orange-100 text-orange-700']
    : d <= 7 ? [`En ${d} días`, 'bg-amber-100 text-amber-800']
    : [`En ${d} días`, 'bg-slate-100 text-slate-600']
  return <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold ${cls}`}>{text}</span>
}

export function EmptyState({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="card rise flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-4 grid size-16 place-items-center rounded-3xl bg-brand-50 text-brand-600">
        <Icon className="size-8" />
      </span>
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-xs text-slate-500">{text}</p>
    </div>
  )
}
