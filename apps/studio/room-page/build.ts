import { readFileSync } from 'node:fs'
import path from 'node:path'
import { build, type Plugin, type Rolldown } from 'vite'

/** The page as one file, because its sandbox may load nothing from Studio, and the licenses of what is in it. */
export async function buildRoomPage(mode: string) {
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
        input: path.join(import.meta.dirname, 'main.ts'),
        output: { format: 'iife' },
      },
    },
  })) as Rolldown.RolldownOutput
  const licenses = output.find(({ fileName }) => fileName === 'licenses.txt')
  if (licenses?.type !== 'asset') throw new Error('Vite wrote no licenses.txt')
  const template = readFileSync(path.join(import.meta.dirname, 'index.html'), 'utf8')
  // These two would end the script early or keep it from ending.
  const code = output[0].code.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
  return {
    html: template.replace('<script></script>', () => `<script>${code}</script>`),
    licenses: String(licenses.source),
  }
}

/** Adds the page to the build of Studio as room.html, where the Worker reads it. Place it after the plugin of the notices. */
export function roomPagePlugin(mode: string): Plugin {
  return {
    name: 'studio-room-page',
    generateBundle: {
      order: 'post',
      async handler(_options, bundle) {
        const { html, licenses } = await buildRoomPage(mode)
        this.emitFile({ type: 'asset', fileName: 'room.html', source: html })
        const list = bundle['licenses.txt']
        if (list?.type !== 'asset') throw new Error('The build has no licenses.txt')
        list.source += `\n\n${licenses}`
      },
    },
  }
}
