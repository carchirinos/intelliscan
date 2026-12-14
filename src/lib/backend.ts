import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Kind, Status } from './analyze'

export interface DocumentRow {
  id: number
  kind: Kind
  title: string
  issuer: string | null
  summary: string
  actions: string[]
  amount: number | null
  due_date: string | null
  doc_date: string | null
  category: string | null
  status: Status
  excerpt: string | null
  ai_explained: boolean
  created_at: string
}

let client: ReturnType<typeof createClient<any>> | undefined

// Un solo cliente para toda la app. La URL y la llave publicable las pone Amplify al compilar.
export function backend() {
  if (!client) {
    client = createClient(import.meta.env.AMPLIFY_BACKEND_URL, import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY, {
      auth: { locale: 'es' },
    })
  }
  return client
}

const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'El correo o la contraseña no coinciden.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ya existe una cuenta con ese correo. Inicia sesión.',
  PASSWORD_TOO_SHORT: 'La contraseña debe tener al menos 10 caracteres.',
  PASSWORD_TOO_LONG: 'La contraseña es demasiado larga.',
  INVALID_EMAIL: 'Ese correo no parece válido.',
  over_request_rate_limit: 'Demasiados intentos. Espera un minuto y vuelve a intentar.',
}

export function friendlyError(error: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!error) return ''
  if (error.status === 0) return 'No pudimos conectar con el servidor. Revisa tu internet.'
  if (error.code && AUTH_ERRORS[error.code]) return AUTH_ERRORS[error.code]
  if (error.message?.includes('300 documentos')) return 'Llegaste al máximo de 300 documentos. Borra algunos para guardar más.'
  return 'Algo salió mal. Intenta de nuevo en un momento.'
}
