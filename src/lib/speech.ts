// Lectura en voz alta con la voz del propio dispositivo (gratis, sin servidores).
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window

function spanishVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'))
  return (
    voices.find((v) => /es-mx/i.test(v.lang)) ??
    voices.find((v) => /es-us|es-419/i.test(v.lang)) ??
    voices[0]
  )
}

export function speak(text: string, onEnd?: () => void) {
  if (!canSpeak()) return
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'es-MX'
  const voice = spanishVoice()
  if (voice) u.voice = voice
  u.rate = 0.95
  u.onend = () => onEnd?.()
  u.onerror = () => onEnd?.()
  speechSynthesis.speak(u)
}

export function stopSpeaking() {
  if (canSpeak()) speechSynthesis.cancel()
}
