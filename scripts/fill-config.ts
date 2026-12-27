// Replaces every ${NAME} in the given files with the environment variable NAME. Do not commit the result.
import { readFileSync, writeFileSync } from 'node:fs'

export function fillConfig(text: string, env: NodeJS.ProcessEnv): string {
  const missing = new Set<string>()
  const filled = text.replace(/\$\{(\w+)\}/g, (_, name: string) => {
    const value = env[name]?.trim()
    if (!value) missing.add(name)
    return value ?? ''
  })
  if (missing.size > 0) throw new Error(`Missing deployment settings: ${[...missing].join(', ')}. docs/self-hosting.md explains them.`)
  return filled
}

if (import.meta.main) {
  const filled = process.argv.slice(2).map((file) => [file, fillConfig(readFileSync(file, 'utf8'), process.env)] as const)
  for (const [file, text] of filled) writeFileSync(file, text)
}
