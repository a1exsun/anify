import path from 'path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { noticesPlugin } from '../../scripts/notices-vite.ts'
import { framePolicy } from './src/frame-policy'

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
        source: `/*\n  Content-Security-Policy: ${policy}\n`,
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

function buildEnv(mode: string, command: string) {
  const env = loadEnv(mode, __dirname)
  const missing = requiredVariables.filter((name) => !env[name]?.trim())
  if (command === 'build' && missing.length > 0) {
    throw new Error(`Missing build variables: ${missing.join(', ')}`)
  }
  return env
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => ({
  plugins: [
    framePolicyPlugin(
      framePolicy({ ...buildEnv(mode, command), DEV: command === 'serve' })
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
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5174,
  },
}))
