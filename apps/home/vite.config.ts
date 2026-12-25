import tailwindcss from '@tailwindcss/postcss'
import { defineConfig, type Plugin } from 'vite'

// The dev server injects inline styles, so only the built page carries the policy.
const contentPolicy: Plugin = {
  name: 'content-policy',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta',
    attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'" },
    injectTo: 'head-prepend',
  }],
}

/** The router's cache keys hold a NUL. The minifier writes it as it is, and the script would look like a binary file. */
const plainText: Plugin = {
  name: 'plain-text',
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) if (file.type === 'chunk') file.code = file.code.replaceAll('\0', '\\x00')
  },
}

export default defineConfig({
  build: { modulePreload: { polyfill: false } },
  css: { postcss: { plugins: [tailwindcss()] } },
  plugins: [contentPolicy, plainText],
  preview: { host: '127.0.0.1', port: 4319, strictPort: true },
  server: { host: '127.0.0.1', port: 5319, strictPort: true },
})
