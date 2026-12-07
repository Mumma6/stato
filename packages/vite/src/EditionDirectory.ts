import * as path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { EditionOptions, editionDescriptorFilename, UrlInventory } from "@stato/core"
import { DeclarationCatalog } from "@stato/core/declaration-catalog"
import { SearchArtifact } from "@stato/search"
import { Array, Effect, FileSystem, Option, Order, Schema } from "effect"
import { ContentError } from "./ContentError.js"
import { inspectEditionArtifact } from "./EditionArtifact.js"
import { renderEditionChoices } from "./EditionChoices.js"
import { escapeMarkup } from "./Metadata.js"

export const editionCatalogFilename = "stato-editions.json"
export const directoryPage = "editions/index.html"

export const openEdition = Effect.fn("stato.openEditionForComposition")(function* (
  directory: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const root = yield* fileSystem.realPath(path.resolve(directory))
  const { descriptor, sha256 } = yield* inspectEditionArtifact(root)
  const { base } = descriptor
  const entry = {
    ...descriptor.edition,
    base,
    coverage: descriptor.coverage,
    descriptor: `${base}${editionDescriptorFilename}`,
    artifactSha256: sha256,
  }
  if (descriptor.coverage === "legacy") {
    return {
      root,
      descriptor,
      entry: {
        ...entry,
        landing: `${base}${descriptor.landing.split("/").map(encodeURIComponent).join("/")}`,
      },
    }
  }

  const inventory = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(UrlInventory))(
    yield* fileSystem.readFileString(path.join(root, descriptor.urls)),
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: root, detail: cause.message })
    }),
  )
  const catalog = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(DeclarationCatalog))(
    yield* fileSystem.readFileString(path.join(root, descriptor.declarations)),
  ).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: root, detail: cause.message })
    }),
  )
  const site = yield* Schema.decodeUnknownEffect(
    Schema.fromJsonString(
      Schema.Struct({
        entryPoints: Schema.Array(Schema.Struct({ url: Schema.String })),
        search: Schema.optionalKey(SearchArtifact),
      }),
    ),
  )(yield* fileSystem.readFileString(path.join(root, descriptor.siteManifest))).pipe(
    Effect.mapError((cause) => {
      return new ContentError({ source: root, detail: cause.message })
    }),
  )
  if (
    site.search !== undefined &&
    (site.search.directory !== `${base}_stato-search/v1/${site.search.build}/` ||
      !descriptor.files.some(({ path }) => {
        return path === `${site.search?.directory.slice(base.length)}manifest.json`
      }))
  ) {
    return yield* new ContentError({
      source: root,
      detail:
        "The edition search manifest is outside its base or missing from its checksum inventory.",
    })
  }
  const preferred = site.entryPoints[0]?.url
  const first =
    inventory.pages.find(({ route }) => {
      return route === "/"
    }) ??
    inventory.pages.find(({ route }) => {
      return `${base}${route.slice(1)}` === preferred
    }) ??
    inventory.pages.find(({ identity }) => {
      return identity.startsWith("guide:")
    }) ??
    inventory.pages[0]
  if (!first) {
    return yield* new ContentError({
      source: root,
      detail: "The edition has no published landing page.",
    })
  }

  return {
    root,
    descriptor,
    inventory,
    catalog,
    entry: {
      ...entry,
      landing: `${base}${first.route.slice(1)}`,
      siteManifest: `${base}${descriptor.siteManifest}`,
      urlInventory: `${base}${descriptor.urls}`,
      ...(site.search === undefined ? {} : { search: site.search }),
      declarationCatalog: `${base}${descriptor.declarations}`,
    },
  }
})

export type EditionEntry = Effect.Success<ReturnType<typeof openEdition>>["entry"]

export const renderDirectory = (
  entries: ReadonlyArray<EditionEntry>,
  defaultBase: string,
  opened: ReadonlyArray<OpenEdition>,
) => {
  const links = Array.map(entries, (entry) => {
    const label = escapeMarkup(`${entry.package} ${entry.release} · ${entry.locale}`)
    const status = escapeMarkup(entry.lifecycle)
    const selected = entry.base === defaultBase ? " · Default" : ""

    return `<li><a href="${escapeMarkup(entry.landing)}" lang="${escapeMarkup(entry.locale)}">${label}</a> <span>${status}${selected}</span></li>`
  })

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Documentation editions</title></head>
<body><main><h1>Documentation editions</h1><ul>${links.join("")}</ul>${renderEditionChoices(opened, defaultBase)}</main></body>
</html>
`
}

export const editionIdentity = (entry: EditionEntry) => {
  return JSON.stringify([entry.package, entry.release, entry.locale])
}

export const EditionCatalog = Schema.Struct({
  format: Schema.Literal("stato-editions"),
  version: Schema.Literal(1),
  defaultBase: Schema.String,
  editions: Schema.Array(
    Schema.Struct({
      ...EditionOptions.fields,
      base: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*$/u)),
      coverage: Schema.Literals(["indexed", "legacy"]),
      descriptor: Schema.String,
      landing: Schema.String,
      artifactSha256: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/u))),
      siteManifest: Schema.optionalKey(Schema.String),
      urlInventory: Schema.optionalKey(Schema.String),
      declarationCatalog: Schema.optionalKey(Schema.String),
      search: Schema.optionalKey(SearchArtifact),
    }),
  ).check(Schema.isMinLength(2)),
})

export const editionCatalog = Effect.fn("stato.editionCatalog")(function* (
  requested: ReadonlyArray<EditionEntry>,
  defaultBase: string,
  source: string,
) {
  const refuse = (detail: string) => {
    return new ContentError({ source, detail })
  }
  const editions = Array.sort(
    requested,
    Order.mapInput(Order.String, (entry: EditionEntry) => {
      return entry.base.toLowerCase()
    }),
  )
  const keys = Array.map(editions, editionIdentity)
  if (Array.dedupe(keys).length !== keys.length) {
    return yield* refuse("Duplicate edition identity for the same package, release and locale.")
  }

  const overlap = Array.findFirst(editions, ({ base }, index) => {
    const next = editions[index + 1]
    const key = base.toLowerCase()

    return (
      base === "/" ||
      key.startsWith("/editions/") ||
      next?.base.toLowerCase().startsWith(key) === true
    )
  })
  if (Option.isSome(overlap)) {
    return yield* refuse("Edition bases overlap or would occupy the reserved /editions/ directory.")
  }
  if (
    !Array.some(editions, ({ base }) => {
      return defaultBase === base
    })
  ) {
    return yield* refuse("The default must name the exact base of a selected edition.")
  }

  return { format: "stato-editions" as const, version: 1 as const, defaultBase, editions }
})

export const catalogJson = (catalog: typeof EditionCatalog.Type) => {
  return `${JSON.stringify(catalog, null, 2)}\n`
}

export type OpenEdition = Effect.Success<ReturnType<typeof openEdition>>

export const copyEdition = Effect.fn("stato.copyVerifiedEdition")(function* (
  { root, descriptor, entry }: OpenEdition,
  destination: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  yield* fileSystem.makeDirectory(path.dirname(destination), { recursive: true })
  yield* fileSystem.copy(root, destination)
  const copied = yield* inspectEditionArtifact(destination)
  if (copied.sha256 !== entry.artifactSha256 || !isDeepStrictEqual(copied.descriptor, descriptor)) {
    return yield* new ContentError({
      source: root,
      detail: "The source edition changed during staging.",
    })
  }
})
