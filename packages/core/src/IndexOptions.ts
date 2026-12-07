import type { HashMap } from "effect"
import type { DirectoryNavigationSource, NavigationConfig } from "./NavigationConfig.js"

import type { NavigationSectionSelection } from "./NavigationSections.js"

export interface IndexOptions {
  readonly base: string
  readonly development?: boolean
  readonly aliases?: Readonly<Record<string, string>>
  /** Owned downloads, keyed by their canonical document route. */
  readonly downloads?: Readonly<Record<string, string>>
  readonly mountedAssets?: HashMap.HashMap<string, HashMap.HashMap<string, string>>
  readonly assets?: ReadonlyArray<string>
  readonly navigationTitles?: Readonly<Record<string, string>>
  readonly navigationSections?: ReadonlyArray<NavigationSectionSelection> | undefined
  readonly navigation?: NavigationConfig | undefined
  readonly directoryNavigation?: ReadonlyArray<DirectoryNavigationSource>
  readonly shortcuts?: ReadonlyArray<{ readonly title: string; readonly target: string }>
  readonly entryPoints?: IndexOptions["shortcuts"]
  readonly configurationSource?: string
}
