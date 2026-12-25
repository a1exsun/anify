import { readFileSync } from 'node:fs'

const fileName = 'licenses.txt'

/**
 * Publishes the licenses of everything in a build as /licenses.txt. Vite lists the npm packages whose JavaScript it bundles;
 * `files` holds the notices of the rest: copied code, styles, fonts and packages that ship no license text.
 */
export function noticesPlugin(files: string[]) {
  return {
    name: 'third-party-notices',
    config: () => ({ build: { license: { fileName } } }),
    generateBundle: {
      order: 'post' as const,
      handler(_options: unknown, bundle: Record<string, { type: string; source?: string | Uint8Array }>) {
        const list = bundle[fileName]
        if (list?.type !== 'asset') throw new Error(`Vite wrote no ${fileName}`)
        list.source = [list.source, ...files.map((file) => readFileSync(file, 'utf8'))].join('\n\n')
      },
    },
  }
}
