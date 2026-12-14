import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Amplify Gen 3 sets these two variables for the build and for `local run`.
// Both are safe in browser code: the publishable key only grants what row level security allows.
const backendUrl = process.env.AMPLIFY_BACKEND_URL ?? ''
const publishableKey = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY ?? ''
const backendOrigin = backendUrl ? new URL(backendUrl).origin : ''

// Content-Security-Policy for the built site (a static site has no server to send headers).
// Only our own files, the Amplify backend, the OCR engine (jsDelivr) and the on-device AI model
// (Hugging Face weights and the WebLLM runtime on GitHub) may load.
function contentSecurityPolicy(): Plugin {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net blob:",
    "worker-src 'self' blob:",
    `connect-src 'self' ${backendOrigin} https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co https://raw.githubusercontent.com`,
    "img-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ]
  return {
    name: 'intelliscan-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const meta = `<meta http-equiv="Content-Security-Policy" content="${directives.join('; ').replace(/\s+/g, ' ')}" />`
      return html.replace('<!-- CSP -->', meta)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  define: {
    'import.meta.env.AMPLIFY_BACKEND_URL': JSON.stringify(backendUrl),
    'import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY': JSON.stringify(publishableKey),
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 7000,
  },
})
