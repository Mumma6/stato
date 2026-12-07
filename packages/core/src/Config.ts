import { Array, Effect, Option, Record, Schema } from "effect"
import { EditionOptions } from "./Edition.js"
import { ExampleVerification } from "./ExampleVerification.js"
import { ExternalHttpUrl } from "./ExternalHttpUrl.js"
import { NavigationConfig, NavigationTarget } from "./NavigationConfig.js"
import { NavigationSectionSelection } from "./NavigationSections.js"
import { PageMetadata, SocialImage } from "./PageMetadata.js"
import { ReaderMessageOptions, resolveReaderMessages } from "./ReaderMessages.js"
import { ReferenceSources } from "./ReferenceSources.js"

const NonEmpty = Schema.Trim.check(Schema.isNonEmpty())

const GuideSource = Schema.Struct({
  baseUrl: ExternalHttpUrl.check(Schema.isPattern(/^[^?#]+$/)),
  repositoryPath: Schema.optionalKey(
    NonEmpty.check(
      Schema.makeFilter(
        (value) => {
          return Array.every(value.split("/"), (segment) => {
            return (
              segment !== "" &&
              segment !== "." &&
              segment !== ".." &&
              !/[\\\p{Cc}\p{Cs}]/u.test(segment)
            )
          })
        },
        { expected: "a repository-relative directory without empty or traversal segments" },
      ),
    ),
  ),
  mode: Schema.optionalKey(Schema.Literals(["edit", "view"])),
})

const PackageMetadataSchema = Schema.declare(
  (input): input is Schema.Decoder<Schema.JsonObject> => {
    return Schema.isSchema(input)
  },
  { expected: "a service-free Effect Schema that decodes package metadata to a JSON object" },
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

const SiteLink = Schema.Struct({ label: NonEmpty, url: ExternalHttpUrl })

export const SiteIdentity = Schema.Struct({
  logo: Schema.optionalKey(
    Schema.String.check(
      Schema.isPattern(/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*$/),
    ),
  ),
  projectLink: Schema.optionalKey(SiteLink),
  headerAction: Schema.optionalKey(SiteLink),
  afterArticle: Schema.optionalKey(SiteLink),
  footer: Schema.optionalKey(Schema.Union([NonEmpty, Schema.Literal(false)])),
  release: Schema.optionalKey(SiteRelease),
})

export type SiteIdentity = typeof SiteIdentity.Type

export const TypeScriptSource = Schema.Struct({
  ...PageMetadata.fields,
  source: NonEmpty.check(Schema.isPattern(/\.ts$/)),
  referenceSources: Schema.optionalKey(ReferenceSources),
  route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/)),
})

export type TypeScriptSource = typeof TypeScriptSource.Type

const HeaderShortcut = Schema.Struct({ title: NonEmpty, target: NavigationTarget })

export const DeclarationCatalogOptions = Schema.Struct({
  package: NonEmpty,
  release: Schema.optionalKey(NonEmpty),
})

export const StatoConfig = Schema.Struct({
  site: Schema.Struct({
    ...SiteIdentity.fields,
    title: NonEmpty,
    socialImage: Schema.optionalKey(SocialImage),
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
  navigationSections: Schema.optionalKey(
    Schema.Array(NavigationSectionSelection).check(Schema.isMinLength(1)),
  ),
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
  declarationCatalog: Schema.optionalKey(DeclarationCatalogOptions),
  edition: Schema.optionalKey(EditionOptions),
  editionAlternates: Schema.optionalKey(Schema.Array(NonEmpty).check(Schema.isMinLength(2))),
  readerMessages: Schema.optionalKey(ReaderMessageOptions),
  guideSource: Schema.optionalKey(GuideSource),
  contentMounts: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        package: NonEmpty,
        directory: NonEmpty,
        guideSource: Schema.optionalKey(GuideSource),
        metadataSchema: Schema.optionalKey(PackageMetadataSchema),
        route: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/)),
      }),
    ),
  ),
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
}).check(
  Schema.makeFilter(
    ({ edition, declarationCatalog }) => {
      return (
        edition === undefined ||
        declarationCatalog === undefined ||
        (edition.package === declarationCatalog.package &&
          (declarationCatalog.release === undefined ||
            edition.release === declarationCatalog.release))
      )
    },
    { expected: "edition and declarationCatalog to describe the same package and release" },
  ),
)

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
        navigationSections: config.navigationSections,
        shortcuts: config.shortcuts ?? [],
        entryPoints: config.entryPoints ?? [],
        markdownOutput: config.markdownOutput ?? true,
        search: config.search ?? true,
        enhanceContent: config.enhanceContent ?? true,
        themePicker: (config.enhanceContent ?? true) && (config.themePicker ?? false),
        contentDir: config.contentDir ?? "content",
        declarationCatalog:
          config.edition === undefined
            ? config.declarationCatalog
            : { package: config.edition.package, release: config.edition.release },
        edition: config.edition,
        editionAlternates: config.editionAlternates,
        readerMessages:
          config.readerMessages === undefined
            ? undefined
            : resolveReaderMessages(config.readerMessages),
        guideSource: config.guideSource,
        contentMounts: config.contentMounts ?? [],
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
