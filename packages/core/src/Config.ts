import { Array, Effect, Option, Record, Schema } from "effect"
import { ExampleVerification } from "./ExampleVerification.js"
import { NavigationConfig, NavigationTarget } from "./NavigationConfig.js"
import { PageMetadata } from "./PageMetadata.js"

const NonEmpty = Schema.Trim.check(Schema.isNonEmpty())

const ProjectUrl = Schema.String.check(
  Schema.makeFilter(
    (value) => {
      return Option.exists(Schema.decodeUnknownOption(Schema.URLFromString)(value), (url) => {
        return (
          /^https?:\/\//i.test(value) &&
          !/[\s\\]/u.test(value) &&
          (url.protocol === "https:" || url.protocol === "http:") &&
          !url.username &&
          !url.password
        )
      })
    },
    { expected: "an absolute HTTP(S) project URL without credentials" },
  ),
)

const SiteRelease = Schema.Union([
  Schema.Struct({
    channel: Schema.Literal("preview"),
    package: NonEmpty,
  }),
  Schema.Struct({
    channel: Schema.Literal("release"),
    package: NonEmpty,
    version: Schema.String.check(Schema.isPattern(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/)),
  }),
])

export const SiteIdentity = Schema.Struct({
  logo: Schema.optionalKey(
    Schema.String.check(
      Schema.isPattern(/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/),
    ),
  ),
  projectLink: Schema.optionalKey(Schema.Struct({ label: NonEmpty, url: ProjectUrl })),
  footer: Schema.optionalKey(Schema.Union([NonEmpty, Schema.Literal(false)])),
  release: Schema.optionalKey(SiteRelease),
})

export type SiteIdentity = typeof SiteIdentity.Type

export const TypeScriptSource = Schema.Struct({
  ...PageMetadata.fields,
  source: NonEmpty.check(Schema.isPattern(/\.ts$/)),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/)),
})

export type TypeScriptSource = typeof TypeScriptSource.Type

const HeaderShortcut = Schema.Struct({ title: NonEmpty, target: NavigationTarget })

export const StatoConfig = Schema.Struct({
  site: Schema.Struct({
    ...SiteIdentity.fields,
    title: NonEmpty,
    url: Schema.optionalKey(
      Schema.String.check(
        Schema.makeFilter(
          (value) => {
            return Option.match(Schema.decodeUnknownOption(Schema.URLFromString)(value), {
              onNone: () => {
                return false
              },
              onSome: (url) => {
                return (
                  (url.protocol === "https:" || url.protocol === "http:") &&
                  url.pathname === "/" &&
                  url.search === "" &&
                  url.hash === "" &&
                  url.username === "" &&
                  url.password === ""
                )
              },
            })
          },
          {
            expected:
              "an HTTP(S) origin without a path, query, credentials or fragment; configure deployment paths with base",
          },
        ),
      ),
    ),
  }),
  verification: Schema.optionalKey(ExampleVerification),
  navigation: Schema.optionalKey(NavigationConfig),
  shortcuts: Schema.optionalKey(Schema.Array(HeaderShortcut)),
  entryPoints: Schema.optionalKey(Schema.Array(HeaderShortcut)),
  navigationTitles: Schema.optionalKey(
    Schema.Record(Schema.String, NonEmpty).check(
      Schema.makeFilter(
        (titles) => {
          return Array.every(Record.keys(titles), (route) => {
            return /^\/(?:[A-Za-z0-9_-]+\/)*$/.test(route)
          })
        },
        { expected: "canonical navigation routes ending in /" },
      ),
    ),
  ),
  aliases: Schema.optionalKey(Schema.Record(Schema.String, NavigationTarget)),
  styles: Schema.optionalKey(Schema.Array(NonEmpty)),
  contentDir: Schema.optionalKey(NonEmpty),
  search: Schema.optionalKey(Schema.Boolean),
  markdownOutput: Schema.optionalKey(Schema.Boolean),
  enhanceContent: Schema.optionalKey(Schema.Boolean),
  themePicker: Schema.optionalKey(Schema.Boolean),
  typescriptReferences: Schema.optionalKey(Schema.Array(TypeScriptSource)),
  components: Schema.optionalKey(NonEmpty),
  diagramRenderer: Schema.optionalKey(NonEmpty),
  references: Schema.optionalKey(NonEmpty),
  schemaReferences: Schema.optionalKey(NonEmpty),
  schemaExplorer: Schema.optionalKey(NonEmpty),
  httpApiExplorer: Schema.optionalKey(NonEmpty),
  base: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/))),
})

export type StatoConfig = typeof StatoConfig.Type

/** Preserve the caller's literal configuration. Vite decodes it when the site loads. */
export const defineConfig = <const Configuration extends StatoConfig>(
  configuration: Configuration,
): Configuration => {
  return configuration
}

export const decodeConfig = Effect.fn("stato.decodeConfig")((input: unknown) => {
  return Schema.decodeUnknownEffect(StatoConfig, { onExcessProperty: "error" })(input).pipe(
    Effect.map((config) => {
      return {
        site: config.site,
        verification: config.verification,
        aliases: config.aliases ?? {},
        styles: config.styles ?? [],
        navigationTitles: config.navigationTitles ?? {},
        navigation: config.navigation,
        shortcuts: config.shortcuts ?? [],
        entryPoints: config.entryPoints ?? [],
        markdownOutput: config.markdownOutput ?? true,
        search: config.search ?? true,
        enhanceContent: config.enhanceContent ?? true,
        themePicker: (config.enhanceContent ?? true) && (config.themePicker ?? false),
        contentDir: config.contentDir ?? "content",
        base: config.base ?? "/",
        components: config.components,
        diagramRenderer: config.diagramRenderer,
        references: config.references ?? config.schemaReferences,
        schemaReferences: config.schemaReferences,
        schemaExplorer: config.schemaExplorer,
        httpApiExplorer: config.httpApiExplorer,
        typescriptReferences: config.typescriptReferences ?? [],
      }
    }),
  )
})
