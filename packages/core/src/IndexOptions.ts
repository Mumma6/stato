import type { NavigationConfig } from "./NavigationConfig.js"

export interface IndexOptions {
  readonly base: string
  readonly development?: boolean
  readonly assets?: ReadonlyArray<string>
  readonly navigationTitles?: Readonly<Record<string, string>>
  readonly navigation?: NavigationConfig | undefined
  readonly configurationSource?: string
}
