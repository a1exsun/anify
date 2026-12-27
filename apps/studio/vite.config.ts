import path from 'path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { noticesPlugin } from '../../scripts/notices-vite.ts'
import { modulePagesPlugin } from './module-page/build.ts'
import { framePolicy, headersFile } from './src/frame-policy.ts'

/**
 * Limits what Studio may embed before any frame exists. The meta tag travels with
 * the page on every host; _headers adds the same policy on hosts that support it.
 */
function framePolicyPlugin(policy: string): Plugin {
  return {
    name: 'studio-frame-policy',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
        injectTo: 'head-prepend',
      },
    ],
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: '_headers',
        source: headersFile(policy),
      })
    },
  }
}

const requiredVariables = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
]
const requiredOrigins = ['VITE_STUDIO_API_URL', 'VITE_WEB_ORIGIN']

function buildEnv(mode: string) {
  const env = loadEnv(mode, import.meta.dirname)
  const missing = [
    ...requiredVariables.filter((name) => !env[name]?.trim()),
    ...requiredOrigins.filter(
      (name) =>
        !URL.canParse(env[name]) || new URL(env[name]).origin !== env[name]
    ),
  ]
  if (mode !== 'test' && missing.length > 0) {
    throw new Error(`Missing or invalid build variables: ${missing.join(', ')}`)
  }
  return env
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  plugins: [
    framePolicyPlugin(
      framePolicy({ ...buildEnv(mode), DEV: command === 'serve' })
    ),
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    noticesPlugin([
      'LICENSE.shadcn-admin',
      'THIRD_PARTY_NOTICES.md',
      'node_modules/tailwindcss/LICENSE',
      'node_modules/tw-animate-css/LICENSE',
    ]),
    modulePagesPlugin(mode),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  build: {
    // Vite 8 starts at Safari 16.4 and writes media queries that iOS 16.0 to 16.3 ignores.
    target: ['chrome107', 'edge107', 'firefox104', 'safari16'],
  },
}))
