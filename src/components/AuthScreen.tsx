import { useState, type FormEvent } from 'react'
import { BellRing, Lock, ShieldCheck, Sparkles, Volume2 } from 'lucide-react'
import { backend, friendlyError } from '../lib/backend'
import { Logo } from './ui'
import { Aurora, FloatingPapers } from './Backdrop'

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const auth = backend().auth
    const { error } =
      mode === 'up'
        ? await auth.signUp.email({ email: email.trim(), password, name: name.trim() || email.split('@')[0] })
        : await auth.signIn.email({ email: email.trim(), password })
    setBusy(false)
    if (error) setError(friendlyError(error))
    else onSignedIn()
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-brand-900">
      <Aurora />

      <div className="relative mx-auto grid min-h-dvh max-w-6xl items-center gap-10 px-5 py-10 lg:grid-cols-2">
        <section className="text-white rise">
          <div className="mb-6 flex items-center gap-3">
            <Logo size={48} />
            <span className="text-2xl font-extrabold tracking-tight">IntelliScan</span>
          </div>
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Tómale foto a cualquier papel.
            <span className="block shimmer-text bg-gradient-to-r from-amber-200 via-pink-200 to-amber-200 bg-clip-text text-transparent">Te decimos qué es y qué hacer.</span>
          </h1>
          <p className="mt-4 max-w-lg text-lg text-indigo-100/90">
            Recibos de luz, tickets, avisos de la escuela, cartas del banco o recetas: IntelliScan te los explica en palabras sencillas y te recuerda las fechas.
          </p>
          <ul className="mt-8 grid max-w-lg gap-3 sm:grid-cols-2">
            {[
              [Lock, 'Tu foto nunca sale de tu celular'],
              [Sparkles, 'IA que corre en tu dispositivo'],
              [BellRing, 'Pendientes con fecha límite'],
              [Volume2, 'Te lo lee en voz alta'],
            ].map(([Icon, text]) => {
              const I = Icon as typeof Lock
              return (
                <li key={text as string} className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-sm font-medium ring-1 ring-white/15">
                  <I className="size-5 text-amber-200" /> {text as string}
                </li>
              )
            })}
          </ul>
          <FloatingPapers />
        </section>

        <section className="card rise mx-auto w-full max-w-md p-6 sm:p-8">
          <div className="mb-6 flex rounded-2xl bg-slate-100 p-1 text-sm font-semibold">
            {(['in', 'up'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setMode(m); setError('') }}
                className={`flex-1 rounded-xl py-2.5 transition ${mode === m ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}
              >
                {m === 'in' ? 'Iniciar sesión' : 'Crear cuenta'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            {mode === 'up' && (
              <div>
                <label className="label" htmlFor="name">Tu nombre</label>
                <input id="name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" placeholder="Ej. María" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Correo electrónico</label>
              <input id="email" className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} autoComplete="email" placeholder="tu@correo.com" />
            </div>
            <div>
              <label className="label" htmlFor="password">Contraseña</label>
              <input id="password" className="field" type="password" required minLength={10} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} placeholder="Mínimo 10 caracteres" />
            </div>
            {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" role="alert">{error}</p>}
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Un momento…' : mode === 'in' ? 'Entrar' : 'Crear mi cuenta'}
            </button>
          </form>

          <p className="mt-6 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            Solo guardamos el resumen que tú confirmas, con números de cuenta, CURP y RFC ocultos. Cada cuenta ve únicamente sus propios documentos.
          </p>
        </section>
      </div>
    </div>
  )
}
