type Value = number | string | boolean
type Values = Record<string, Value>

export interface Param {
  id: string
  value: Value
  initial: Value
  min?: number
  max?: number
  options?: Value[]
}

export interface Adapter {
  describe(): Promise<Param[]>
  apply(id: string, value: Value): Promise<Values>
  reset(id: string | null): Promise<Values>
}

/** Further models of a test build, name to label. Import it through the anify-e2e condition, see CONTRACT.md; never read it from a URL, storage or a message. */
export type Models = Readonly<Record<string, string>>

/** Returns null in an ordinary build. */
export function mountOverlay(options: {
  gameWindow: Window
  gameOrigin: string
  focusTarget: HTMLElement
  models?: Models
  parent?: HTMLElement
}): { focus(): void; destroy(): void } | null

/** Returns null in an ordinary build. */
export function connectGame(options: {
  origins: string[]
  build: 'development' | 'test'
  source: 'ue' | 'simulated'
  adapter: Adapter
  models?: Models
}): {
  metrics(frame: number, frameMs: number[]): void
  changed(values: Values): void
  close(): void
} | null
