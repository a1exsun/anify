import { readFileSync } from 'node:fs'
import path from 'node:path'
import { GALLERY } from '../shared/gallery.ts'
import { build, type Plugin, type Rolldown } from 'vite'

/** The files of the website that lie beside the page of a world. */
export const galleryFile = (picture: string) => readFileSync(path.join(import.meta.dirname, '../../web/public', picture))

/** The page of a kind as one file, because its sandbox may load nothing from Studio, and the licenses of what is in it. */
export async function buildPage(kind: 'room' | 'world' | 'chat', mode: string) {
  const { output } = (await build({
    configFile: false,
    root: import.meta.dirname,
    envDir: path.dirname(import.meta.dirname),
    mode,
    logLevel: 'warn',
    build: {
      write: false,
      modulePreload: false,
      license: { fileName: 'licenses.txt' },
      target: 'safari16',
      rolldownOptions: {
        // Vite's helper for import() holds it, in a branch that a page of one file never takes.
        checks: { emptyImportMeta: false },
        input: path.join(import.meta.dirname, `${kind}.ts`),
        output: { format: 'iife', codeSplitting: false },
      },
    },
  })) as Rolldown.RolldownOutput
  const licenses = output.find(({ fileName }) => fileName === 'licenses.txt')
  if (licenses?.type !== 'asset') throw new Error('Vite wrote no licenses.txt')
  const template = readFileSync(path.join(import.meta.dirname, `${kind}.html`), 'utf8')
  // These two would end the script early or keep it from ending.
  const code = output[0].code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
  return {
    html: template.replace('<script></script>', () => `<script>${code}</script>`),
    licenses: String(licenses.source),
  }
}

/** Adds the pages to the build of Studio as room.html, world.html and chat.html, where the Worker reads them, and the gallery. Place it after the plugin of the notices. */
export function modulePagesPlugin(mode: string): Plugin {
  return {
    name: 'studio-module-pages',
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const list = bundle['licenses.txt']
        if (list?.type !== 'asset') throw new Error('The build has no licenses.txt')
        for (const kind of ['room', 'world', 'chat'] as const) {
          const { html, licenses } = await buildPage(kind, mode)
          this.emitFile({ type: 'asset', fileName: `${kind}.html`, source: html })
          list.source += `\n\n${licenses}`
        }
        for (const { path: picture } of GALLERY) this.emitFile({ type: 'asset', fileName: `gallery${picture}`, source: galleryFile(picture) })
      },
    },
  }
}
