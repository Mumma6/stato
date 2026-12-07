import { EditionOptions, SiteIdentity } from "@stato/core"
import { SearchArtifact, SearchArtifactError, SearchArtifactReader } from "@stato/search"
import { Console, Effect, Option, Schema } from "effect"
import { Argument, Command, Flag } from "effect/cli"
import { CommandFailure, commandFailure } from "./CommandFailure.js"

const Base = Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u))
const Site = Schema.Struct({
  version: Schema.Literal(1),
  base: Base,
  release: SiteIdentity.fields.release,
  edition: Schema.optionalKey(EditionOptions),
  entryPoints: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      url: Schema.String,
      markdown: Schema.optionalKey(Schema.String),
    }),
  ),
  markdownIndex: Schema.optionalKey(Schema.String),
  declarationDiscovery: Schema.optionalKey(
    Schema.Struct({
      version: Schema.Literal(1),
      directory: Schema.String,
      packages: Schema.Array(Schema.Struct({ name: Schema.String, release: Schema.String })),
      maximumBytes: Schema.Int,
      maximumEdges: Schema.Int,
      omittedRecords: Schema.Int,
    }),
  ),
  search: Schema.optionalKey(SearchArtifact),
})
const Editions = Schema.Struct({
  format: Schema.Literal("stato-editions"),
  version: Schema.Literal(1),
  editions: Schema.Array(
    Schema.Struct({
      ...EditionOptions.fields,
      base: Base,
      coverage: Schema.Literals(["indexed", "legacy"]),
    }),
  ),
})

const openAddress = (manifest: string) => {
  return Effect.try({
    try: () => {
      const url = new URL(manifest)
      const supported =
        url.pathname.endsWith("/stato-site.json") || url.pathname === "/stato-editions.json"

      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !supported
      ) {
        throw new Error("Provide an HTTP(S) URL to stato-site.json or /stato-editions.json.")
      }

      return url
    },
    catch: commandFailure("discover", manifest),
  })
}

const readJsonOn = (origin: string) => {
  return (source: string) => {
    return Effect.tryPromise({
      try: async (signal): Promise<unknown> => {
        const url = new URL(source, origin)

        if (url.origin !== origin) {
          throw new Error("Discovery requests must stay on the manifest origin.")
        }

        const response = await fetch(url, { signal, redirect: "error" })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        return response.json()
      },
      catch: () => {
        return new SearchArtifactError({ source })
      },
    }).pipe(
      Effect.timeoutOrElse({
        duration: "10 seconds",
        orElse: () => {
          return Effect.fail(new SearchArtifactError({ source }))
        },
      }),
    )
  }
}

const optionalString = (name: string, description: string) => {
  return Flag.String(name).pipe(Flag.withDescription(description), Flag.optional)
}

export const discoveryCommand = Command.make(
  "discover",
  {
    manifest: Argument.String("manifest"),
    query: optionalString("query", "Search text, ranked with the same rules as the search page"),
    owner: optionalString("edition-package", "Exact package documented by the edition"),
    release: optionalString("release", "Exact documented release"),
    locale: optionalString("locale", "Exact edition locale"),
    package: optionalString(
      "package",
      "Filter search to guides or references owned by this package",
    ),
    section: optionalString("section", "Filter search to this configured navigation section"),
  },
  Effect.fn(function* (input) {
    const url = yield* openAddress(input.manifest)
    const readJson = readJsonOn(url.origin)
    const fail = (detail: string) => {
      return new CommandFailure({ operation: "discover", source: input.manifest, detail })
    }
    const owner = Option.getOrUndefined(input.owner)
    const release = Option.getOrUndefined(input.release)
    const locale = Option.getOrUndefined(input.locale)
    const requested = { package: owner, release, locale }
    const recovery = new URL("/editions/", url).href
    const composed = url.pathname === "/stato-editions.json"
    let base = url.pathname.slice(0, -"stato-site.json".length)
    let edition: EditionOptions | undefined

    if (composed) {
      if (!owner || !release || !locale) {
        return yield* fail("A composed catalog requires --edition-package, --release and --locale.")
      }

      const catalog = yield* Schema.decodeUnknownEffect(Editions)(
        yield* readJson(url.pathname).pipe(
          Effect.mapError(({ source }) => {
            return fail(`Could not read ${source}.`)
          }),
        ),
      ).pipe(Effect.mapError(commandFailure("decode edition catalog", url.href)))
      const match = catalog.editions.find((entry) => {
        return entry.package === owner && entry.release === release && entry.locale === locale
      })

      if (match === undefined || match.coverage === "legacy") {
        return yield* Console.log(
          JSON.stringify({
            version: 1,
            status: match === undefined ? "missing" : "legacy",
            requested,
            recovery,
          }),
        )
      }

      base = match.base
      edition = {
        package: match.package,
        release: match.release,
        locale: match.locale,
        lifecycle: match.lifecycle,
      }
    } else if (owner !== undefined || release !== undefined || locale !== undefined) {
      return yield* fail("Edition selectors require the composed /stato-editions.json catalog.")
    }

    const source = `${base}stato-site.json`
    const site = yield* Schema.decodeUnknownEffect(Site)(
      yield* readJson(source).pipe(
        Effect.mapError(() => {
          return fail(`Could not read ${source}.`)
        }),
      ),
    ).pipe(Effect.mapError(commandFailure("decode site manifest", source)))

    if (
      site.base !== base ||
      (edition !== undefined &&
        site.edition !== undefined &&
        (site.edition.package !== edition.package ||
          site.edition.release !== edition.release ||
          site.edition.locale !== edition.locale ||
          site.edition.lifecycle !== edition.lifecycle))
    ) {
      return yield* fail("The site manifest does not describe the selected edition and base.")
    }

    edition ??= site.edition
    const text = Option.getOrUndefined(input.query)?.trim()
    const artifact = site.search

    if (
      artifact !== undefined &&
      artifact.directory !== `${base}_stato-search/v1/${artifact.build}/`
    ) {
      return yield* fail("The search artifact does not belong to this edition.")
    }

    const results =
      !text || artifact === undefined
        ? undefined
        : yield* Effect.gen(function* () {
            const reader = yield* SearchArtifactReader

            return yield* reader.query({ artifact, edition }, text, {
              package: Option.getOrUndefined(input.package),
              section: Option.getOrUndefined(input.section),
            })
          }).pipe(
            Effect.provide(SearchArtifactReader.layer(readJson)),
            Effect.mapError(({ source }) => {
              return fail(`Could not read a valid search artifact at ${source}.`)
            }),
          )

    return yield* Console.log(
      JSON.stringify({
        version: 1,
        status: edition?.lifecycle === "archived" ? "archived" : "available",
        edition,
        release: site.release,
        recovery: composed ? recovery : undefined,
        manifest: new URL(source, url).href,
        entryPoints: site.entryPoints.slice(0, 30),
        markdownIndex: site.markdownIndex,
        declarationDiscovery: site.declarationDiscovery,
        search: text
          ? {
              status:
                results === undefined
                  ? "disabled"
                  : results.unavailable
                    ? "unavailable"
                    : "available",
              results: results?.results ?? [],
            }
          : undefined,
      }),
    )
  }),
).pipe(
  Command.withDescription("Read edition entry points and query the published static search index"),
)
