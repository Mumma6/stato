import { createHash } from "node:crypto"
import * as path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EditionDescriptor,
  type EditionOptions,
  editionDescriptorFilename,
  inventoryFilename,
  UrlInventory,
} from "@stato/core"
import { DeclarationCatalog, declarationCatalogFilename } from "@stato/core/declaration-catalog"
import { Array, Effect, FileSystem, HashMap, HashSet, Option, Order, Schema } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { ContentError } from "./ContentError.js"

const Manifest = Schema.fromJsonString(
  Schema.Struct({
    name: Schema.Literals(["stato-docs", "@stato/vite"]),
    version: Schema.String.check(Schema.isNonEmpty()),
  }),
)
const IndexedSite = Schema.fromJsonString(
  Schema.Struct({
    version: Schema.Literal(1),
    base: Schema.String,
    urlInventory: Schema.String,
    declarationCatalog: Schema.String,
    editionDescriptor: Schema.String,
  }),
)

const problem = (source: string, detail: string) => {
  return new ContentError({ source, detail })
}

const readProducer = Effect.fn("stato.readEditionProducer")(function* () {
  const fileSystem = yield* FileSystem.FileSystem
  const location = new URL("../package.json", import.meta.url)
  const workspace = fileURLToPath(location)
  const manifest = (yield* fileSystem.exists(workspace))
    ? workspace
    : fileURLToPath(new URL("../../../package.json", import.meta.url))

  const contents = yield* fileSystem.readFileString(manifest)
  return yield* Schema.decodeUnknownEffect(Manifest)(contents).pipe(
    Effect.mapError((cause) => {
      return problem(manifest, cause.message)
    }),
  )
})

const readFiles = Effect.fn("stato.readEditionFiles")(function* (root: string) {
  const fileSystem = yield* FileSystem.FileSystem
  const walk = (
    directory: string,
  ): Effect.Effect<ReadonlyArray<string>, ContentError | PlatformError> => {
    return Effect.gen(function* () {
      const entries = yield* fileSystem.readDirectoryEntries(path.join(root, directory))
      const groups = yield* Effect.forEach(entries, (entry) => {
        const name = path.posix.join(directory, entry.name)
        if (entry.type === "Directory") {
          return walk(name)
        }
        if (entry.type === "File") {
          return Effect.succeed(name === editionDescriptorFilename ? [] : [name])
        }

        return Effect.fail(
          problem(name, "Edition artifacts may contain only files and directories."),
        )
      })

      return Array.flatten(groups)
    })
  }
  const names = Array.sort(yield* walk(""), Order.String)

  return yield* Effect.forEach(names, (name) => {
    return fileSystem.readFile(path.join(root, name)).pipe(
      Effect.map((contents) => {
        return {
          path: name,
          bytes: contents.byteLength,
          sha256: createHash("sha256").update(contents).digest("hex"),
        }
      }),
    )
  })
})

const validateInventory = Effect.fn("stato.validateEditionInventory")(function* (
  root: string,
  descriptor: EditionDescriptor,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const files = HashSet.fromIterable(
    Array.map(descriptor.files, (file) => {
      return file.path
    }),
  )
  const required = (name: string) => {
    return HashSet.has(files, name)
  }

  if (descriptor.coverage === "legacy") {
    if (!required(descriptor.landing)) {
      return yield* problem(root, `Missing legacy landing file ${descriptor.landing}.`)
    }

    return
  }

  const absent = Array.findFirst(
    [descriptor.siteManifest, descriptor.urls, descriptor.declarations, "404.html", "stato.css"],
    (name) => {
      return !required(name)
    },
  )
  if (Option.isSome(absent)) {
    return yield* problem(root, `Missing required edition asset ${absent.value}.`)
  }

  const site = yield* Schema.decodeUnknownEffect(IndexedSite)(
    yield* fileSystem.readFileString(path.join(root, descriptor.siteManifest)),
  ).pipe(
    Effect.mapError((cause) => {
      return problem(descriptor.siteManifest, cause.message)
    }),
  )
  const inventory = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(UrlInventory))(
    yield* fileSystem.readFileString(path.join(root, descriptor.urls)),
  ).pipe(
    Effect.mapError((cause) => {
      return problem(descriptor.urls, cause.message)
    }),
  )
  const catalog = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(DeclarationCatalog))(
    yield* fileSystem.readFileString(path.join(root, descriptor.declarations)),
  ).pipe(
    Effect.mapError((cause) => {
      return problem(descriptor.declarations, cause.message)
    }),
  )

  const { base } = descriptor
  if (
    inventory.base !== base ||
    site.base !== base ||
    site.urlInventory !== `${base}${descriptor.urls}` ||
    site.declarationCatalog !== `${base}${descriptor.declarations}` ||
    site.editionDescriptor !== `${base}${editionDescriptorFilename}`
  ) {
    return yield* problem(
      root,
      "The edition base does not match the site manifest and URL inventory.",
    )
  }
  if (
    !Array.some(catalog.packages, ({ name, release }) => {
      return (
        name === descriptor.edition.package &&
        release.state === "known" &&
        release.value === descriptor.edition.release
      )
    })
  ) {
    return yield* problem(
      root,
      "The edition package and release do not match the declaration catalog.",
    )
  }
  const pages = HashMap.fromIterable(
    Array.map(inventory.pages, (page) => {
      return [`${base}${page.route.slice(1)}`, page] as const
    }),
  )
  const identities = Array.map(inventory.pages, ({ identity }) => {
    return identity
  })
  if (
    HashMap.size(pages) !== inventory.pages.length ||
    Array.dedupe(identities).length !== identities.length
  ) {
    return yield* problem(
      root,
      "Conflicting route or page identities in the edition URL inventory.",
    )
  }
  const missingPage = Array.findFirst(inventory.pages, (page) => {
    return (
      [page.route, ...page.aliases].find((route) => {
        return !required(`${route.slice(1)}index.html`)
      }) !== undefined
    )
  })
  if (Option.isSome(missingPage)) {
    return yield* problem(root, `Missing published page or alias for ${missingPage.value.route}.`)
  }
  const brokenCitation = Array.findFirst(catalog.records, ({ citation }) => {
    const page = HashMap.get(pages, citation.route)

    return (
      Option.isNone(page) ||
      (citation.fragment !== undefined &&
        !Array.some(page.value.anchors, ({ id }) => {
          return id === citation.fragment
        }))
    )
  })
  if (Option.isSome(brokenCitation)) {
    const { route, fragment } = brokenCitation.value.citation
    return yield* problem(
      root,
      `Edition declaration cites an unavailable destination: ${route}#${fragment ?? ""}.`,
    )
  }
})

export const writeEditionArtifact = Effect.fn("stato.writeEditionArtifact")(function* (
  root: string,
  edition: EditionOptions,
  base: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const filename = path.join(root, editionDescriptorFilename)
  const producer = yield* readProducer()
  const descriptor = yield* Schema.decodeUnknownEffect(EditionDescriptor)({
    format: "stato-edition",
    version: 1,
    edition,
    base,
    coverage: "indexed",
    producer,
    siteManifest: "stato-site.json",
    urls: inventoryFilename,
    declarations: declarationCatalogFilename,
    files: yield* readFiles(root),
  }).pipe(
    Effect.mapError((cause) => {
      return problem(filename, cause.message)
    }),
  )
  yield* validateInventory(root, descriptor)
  yield* fileSystem.writeFileString(filename, `${JSON.stringify(descriptor, null, 2)}\n`)
})

export const inspectEditionArtifact = Effect.fn("stato.inspectEditionArtifact")(function* (
  root: string,
) {
  const fileSystem = yield* FileSystem.FileSystem
  const filename = path.join(root, editionDescriptorFilename)
  const entries = yield* fileSystem.readDirectoryEntries(root)
  if (
    !Array.some(entries, (entry) => {
      return entry.name === editionDescriptorFilename && entry.type === "File"
    })
  ) {
    return yield* problem(filename, "The edition descriptor must be an ordinary file.")
  }

  const decodeError = (cause: { readonly message: string }) => {
    return problem(filename, cause.message)
  }
  const bytes = yield* fileSystem.readFile(filename)
  const input = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.JsonObject))(
    Buffer.from(bytes).toString("utf8"),
  ).pipe(Effect.mapError(decodeError))
  if (input.format !== "stato-edition" || input.version !== 1) {
    const version = typeof input.version === "number" ? input.version : "unknown"
    return yield* problem(
      filename,
      `Unsupported edition descriptor format or version (${version}). Expected stato-edition version 1.`,
    )
  }
  const descriptor = yield* Schema.decodeUnknownEffect(EditionDescriptor)(input).pipe(
    Effect.mapError(decodeError),
  )
  const actual = HashMap.fromIterable(
    Array.map(yield* readFiles(root), (file) => {
      return [file.path, file] as const
    }),
  )
  const mismatch = Array.findFirst(descriptor.files, (record) => {
    const file = HashMap.get(actual, record.path)
    return (
      Option.isNone(file) ||
      file.value.bytes !== record.bytes ||
      file.value.sha256 !== record.sha256
    )
  })
  if (Option.isSome(mismatch)) {
    return yield* problem(root, `Missing or changed edition file ${mismatch.value.path}.`)
  }
  if (HashMap.size(actual) !== descriptor.files.length) {
    return yield* problem(root, "The edition contains files absent from its integrity inventory.")
  }

  yield* validateInventory(root, descriptor)

  return { descriptor, sha256: createHash("sha256").update(bytes).digest("hex") }
})

export const readEditionArtifact = (root: string) => {
  return inspectEditionArtifact(root).pipe(
    Effect.map(({ descriptor }) => {
      return descriptor
    }),
  )
}
