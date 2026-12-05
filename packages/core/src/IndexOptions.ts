import type { NavigationConfig } from "./NavigationConfig.js"

export interface IndexOptions {
  readonly base: string
  readonly development?: boolean
  readonly aliases?: Readonly<Record<string, string>>
  /** Owned downloads, keyed by their canonical document route. */
  readonly downloads?: Readonly<Record<string, string>>
  readonly assets?: ReadonlyArray<string>
  readonly navigationTitles?: Readonly<Record<string, string>>
  readonly navigation?: NavigationConfig | undefined
  readonly configurationSource?: string
}
