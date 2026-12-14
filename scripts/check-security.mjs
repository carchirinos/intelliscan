// Prueba de seguridad del backend: dos usuarios nuevos; cada uno solo ve sus documentos,
// y sin sesión no se ve nada. Úsalo solo contra el entorno local o preview, nunca production.
// AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... CHECK_LOGIN_PASSWORD=... node scripts/check-security.mjs
import { createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const password = process.env.CHECK_LOGIN_PASSWORD
async function user(tag) {
  const backend = createClientFromEnv()
  const email = `check-${tag}-${Date.now()}@intelliscan.dev`
  console.log('test user:', email)
  for (const r of [await backend.auth.signUp.email({ email, password, name: tag }), await backend.auth.signIn.email({ email, password })])
    if (r.error) throw new Error(r.error.message)
  return backend
}
const a = await user('a'), b = await user('b')
const ins = await a.from('documents').insert({ kind: 'ticket', title: 'Prueba', summary: 'solo a lo ve', amount: 10 }).select()
if (ins.error) throw new Error(`${ins.error.code} ${ins.error.message}`)
try {
  const own = (await a.from('documents').select('id')).data?.length
  const other = (await b.from('documents').select('id')).data?.length
  const anon = (await createClientFromEnv().from('documents').select('id')).data?.length ?? 0
  const upd = await b.from('documents').update({ title: 'hackeado' }).eq('id', ins.data[0].id).select()
  const stolen = (upd.data?.length ?? 0)
  const forged = await b.from('documents').insert({ kind: 'otro', title: 'x', summary: 'x', owner_id: 'otro-usuario' })
  const bad = await a.from('documents').insert({ kind: 'malicioso', title: 'x', summary: 'x' })
  const ok = own === 1 && other === 0 && anon === 0 && stolen === 0 && !!forged.error && !!bad.error
  console.log({ own, other, anon, stolen, forgedBlocked: !!forged.error, invalidKindBlocked: !!bad.error }, ok ? 'OK' : 'FAIL')
  process.exitCode = ok ? 0 : 1
} finally {
  if (ins.data?.[0]) await a.from('documents').delete().eq('id', ins.data[0].id)
}
