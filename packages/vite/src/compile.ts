import * as path from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"
import {
  buildDocumentIndex,
  type DeclarationUses,
  editionDescriptorFilename,
  englishReaderMessages,
  inventoryFilename,
  isLegacyNavigation,
  urlInventoryFor,
} from "@stato/core"
import { declarationCatalogFilename } from "@stato/core/declaration-catalog"
import { searchDirectory } from "@stato/search"
import { Array, Effect, FileSystem, HashMap, HashSet, Option, Ref, type Schema } from "effect"
import { loadCodeSources } from "./CodeSources.js"
import { discoverMountedPages } from "./ContentMounts.js"
import { loadSiteConfig, type StatoOptions } from "./config.js"
import { ContentError, discoverFiles, discoverPages } from "./content.js"
import {
  declarationDiscoveryDirectory,
  publishDeclarationDiscovery,
} from "./DeclarationDiscovery.js"
import { publishDeclarationCatalog } from "./DeclarationPublication.js"
import { declarationReverseLinks } from "./DeclarationReverseLinks.js"
import { diagramDirectory, renderDiagrams } from "./DiagramRenderer.js"
import { loadDirectoryNavigation } from "./DirectoryNavigation.js"
import { editionAlternates } from "./EditionAlternates.js"
import { highlightPages } from "./Highlighting.js"
import { attachHttpApiExplorers, loadHttpApiExplorers } from "./HttpApiExplorers.js"
import { loadMarkdownComponents } from "./MarkdownComponents.js"
import { sitemapFor } from "./Metadata.js"
import { loadMountedAssets } from "./MountedAssets.js"
import {
  conflictingPublicationFile,
  discoveryIndex,
  pageMarkdown,
  siteInformation,
  unpublishedMarkdown,
} from "./markdown/publication.js"
import { renderNavigationDirectory } from "./NavigationDirectory.js"
import { renderNotFoundPage } from "./NotFoundRendering.js"
import { aliasClient, pageAliasOutput } from "./PageAliasOutput.js"
import { loadReferences } from "./references.js"
import { prepareRendering, renderPreparedPage } from "./render.js"
import { embedSchemaReferences, publishSchemaEmbeddings } from "./SchemaEmbeddings.js"
import { loadSchemaExplorers } from "./SchemaExplorerSource.js"
import { publishSearch } from "./SearchPublication.js"
import { renderSearchPage } from "./SearchRendering.js"
import { navigationDirectory } from "./SidebarProjection.js"
import { themeResource } from "./ThemeResource.js"
import { loadTypeScriptReference } from "./typescript.js"

interface CachedPage {
  readonly input: Parameters<typeof renderPreparedPage>[0]
  readonly html: string
  readonly markdown?: string
}

export interface RenderCache {
  readonly shared: Parameters<typeof renderPreparedPage>[1]
  readonly pages: HashMap.HashMap<string, CachedPage>
}

export const compileWithCache = Effect.fn("stato.compileSite")(function* (
  root: string,
  options: StatoOptions = {},
  development = false,
  onDependencies: (paths: ReadonlyArray<string>) => void = () => {},
  cache?: Ref.Ref<RenderCache | undefined>,
) {
  const fileSystem = yield* FileSystem.FileSystem

  const config = yield* loadSiteConfig(root, options, {
    command: development ? "serve" : "build",
    mode: development ? "development" : "production",
  })

  const verified = yield* Effect.gen(function* () {
    if (development || config.verification === undefined) {
      return undefined
    }

    const { exampleReportFilename, verifyExamples } = yield* Effect.promise(() => {
      return import("./ExampleVerifier.js")
    })
    const examples = yield* verifyExamples(root, config.verification).pipe(
      Effect.mapError((cause) => {
        return new ContentError({
          source: cause.source,
          detail: cause.detail,
          ...(cause.code === undefined ? {} : { code: cause.code }),
          ...(cause.line === undefined ? {} : { line: cause.line }),
        })
      }),
    )

    return {
      examples,
      resource: {
        fileName: exampleReportFilename,
        contentType: "application/json; charset=utf-8",
        content: `${JSON.stringify(
          {
            version: 1,
            examples: Array.map(examples, ({ source, fenceLine, snippetLine, mode, outcome }) => {
              return { source, fenceLine, snippetLine, mode, outcome }
            }),
          },
          null,
          2,
        )}\n`,
      },
    }
  })

  const verification = verified === undefined ? [] : [verified.resource]
  const content = path.resolve(root, config.contentDir)

  const publicDir = path.resolve(root, "public")

  const sourceDependencies =
    config.references === undefined
      ? []
      : [path.resolve(root, config.references), path.dirname(path.resolve(root, config.references))]

  const dependencies = [
    ...config.dependencies,
    content,
    ...config.contentMounts.map((mount) => {
      return path.resolve(root, mount.directory)
    }),
    publicDir,
    fileURLToPath(import.meta.resolve("@stato/theme/style.css")),
    ...Array.flatMap(config.editionAlternates ?? [], (directory) => {
      return [
        path.resolve(root, directory, editionDescriptorFilename),
        path.resolve(root, directory, inventoryFilename),
      ]
    }),
    ...sourceDependencies,
    ...(config.diagramRenderer === undefined ? [] : [path.resolve(root, config.diagramRenderer)]),
    ...(config.components ? [path.resolve(root, config.components)] : []),
    ...(config.schemaExplorer === undefined ? [] : [path.resolve(root, config.schemaExplorer)]),
    ...(config.httpApiExplorer === undefined ? [] : [path.resolve(root, config.httpApiExplorer)]),
    ...Array.map(config.styles, (file) => {
      return path.resolve(root, file)
    }),
    ...Array.map(config.typescriptReferences, (selection) => {
      return path.resolve(root, selection.source)
    }),
  ]

  yield* Effect.sync(() => {
    return onDependencies(dependencies)
  })

  const generated =
    config.references === undefined
      ? {
          pages: [],
          dependencies: [],
          resources: [],
          schemaDeclarations: [],
          httpDeclarations: [],
          rpcDeclarations: [],
          cliDeclarations: [],
          schemas: HashMap.empty<string, Schema.Top>(),
        }
      : yield* loadReferences(
          root,
          config.references,
          {
            command: development ? "serve" : "build",
            mode: development ? "development" : "production",
          },
          (paths) => {
            return onDependencies([...dependencies, ...paths])
          },
          config.declarationCatalog !== undefined,
        )

  const typescript = yield* Effect.forEach(config.typescriptReferences, (selection) => {
    return loadTypeScriptReference(root, selection)
  })

  const typeDependencies = Array.flatMap(typescript, (page) => {
    return page.dependencies
  })

  yield* Effect.sync(() => {
    return onDependencies([...dependencies, ...generated.dependencies, ...typeDependencies])
  })

  const components = config.components
    ? yield* loadMarkdownComponents(
        root,
        config.components,
        {
          command: development ? "serve" : "build",
          mode: development ? "development" : "production",
        },
        (paths) => {
          return onDependencies([
            ...dependencies,
            ...generated.dependencies,
            ...typeDependencies,
            ...paths,
          ])
        },
      )
    : undefined

  const local = yield* discoverPages(content, {
    development,
    ...(config.guideSource === undefined ? {} : { guideSource: config.guideSource }),
    components: components?.definitions,
    allowEmpty:
      config.references !== undefined ||
      config.typescriptReferences.length > 0 ||
      config.contentMounts.length > 0,
  })

  const mounted = yield* discoverMountedPages(
    root,
    content,
    config.contentMounts,
    components?.definitions,
    development,
    (paths) => {
      return onDependencies([...dependencies, ...paths])
    },
  )
  const authored = [...local, ...mounted.pages]

  const explorers =
    config.schemaExplorer === undefined
      ? { definitions: {}, dependencies: [] }
      : yield* loadSchemaExplorers(root, config.schemaExplorer, {
          command: development ? "serve" : "build",
          mode: development ? "development" : "production",
        })

  const httpApiExplorers =
    config.httpApiExplorer === undefined
      ? { definitions: {}, dependencies: [] }
      : yield* loadHttpApiExplorers(root, config.httpApiExplorer, {
          command: development ? "serve" : "build",
          mode: development ? "development" : "production",
        })

  const knownDependencies = [
    ...dependencies,
    ...mounted.roots,
    ...Array.flatMap(authored, (page) => {
      return page.partialDependencies ?? []
    }),
    ...generated.dependencies,
    ...typeDependencies,
    ...(components?.dependencies ?? []),
    ...explorers.dependencies,
    ...httpApiExplorers.dependencies,
  ]

  yield* Effect.sync(() => {
    return onDependencies(knownDependencies)
  })
  const connected = yield* attachHttpApiExplorers(
    [...authored, ...generated.pages, ...typescript],
    httpApiExplorers.definitions,
    config.httpApiExplorer ?? root,
  )
  const sources = yield* loadCodeSources(
    root,
    content,
    connected,
    development,
    generated.schemas,
    (files) => {
      return onDependencies([...knownDependencies, ...files])
    },
    config.declarationCatalog !== undefined,
  )
  const highlighted = yield* highlightPages(sources.pages)
  const embedded = yield* embedSchemaReferences(highlighted, development, explorers.definitions)
  const diagrams = yield* renderDiagrams(
    embedded,
    root,
    config.base,
    config.diagramRenderer,
    {
      command: development ? "serve" : "build",
      mode: development ? "development" : "production",
    },
    (files) => {
      return onDependencies([...knownDependencies, ...sources.dependencies, ...files])
    },
  )
  const pages = diagrams.pages

  const assets = (yield* fileSystem.exists(publicDir)) ? yield* discoverFiles(publicDir) : []

  if (
    (config.site.url !== undefined && Array.contains(assets, "sitemap.xml")) ||
    Array.contains(assets, "stato.css") ||
    (config.themePicker && Array.contains(assets, themeResource.fileName)) ||
    Array.some(assets, (asset) => {
      return asset.endsWith(".html")
    })
  ) {
    return yield* new ContentError({
      source: publicDir,
      detail:
        "Public assets cannot replace generated HTML, stato.css, the enabled theme script or the configured sitemap.xml.",
    })
  }

  if (
    config.diagramRenderer !== undefined &&
    assets.some((asset) => {
      return asset.toLowerCase().split("/")[0] === diagramDirectory
    })
  ) {
    return yield* new ContentError({
      source: publicDir,
      detail: `The ${diagramDirectory}/ output directory is reserved when diagramRenderer is configured.`,
    })
  }

  if (
    Array.some(generated.resources, (resource) => {
      return Array.contains(assets, resource.fileName)
    })
  ) {
    return yield* new ContentError({
      source: publicDir,
      detail: "A public asset collides with generated OpenAPI output.",
    })
  }

  const { title: siteTitle, url: origin, socialImage, ...identity } = config.site
  if (
    Object.keys(config.aliases).length &&
    config.enhanceContent &&
    assets.some((file) => {
      return file === aliasClient.fileName || file.startsWith(`${aliasClient.fileName}/`)
    })
  ) {
    return yield* new ContentError({
      source: publicDir,
      detail: `${aliasClient.fileName} is reserved for page aliases.`,
    })
  }

  if (identity.logo && !assets.includes(identity.logo.slice(1))) {
    return yield* new ContentError({
      source: path.resolve(root, options.configFile ?? "stato.config.ts"),
      detail: `site.logo must identify an existing file in public/: ${identity.logo}`,
    })
  }

  const markdownFiles = config.markdownOutput
    ? [
        "llms.txt",
        ...pages.flatMap(({ document }) => {
          return document.metadata.draft ? [] : [`${document.route.slice(1)}index.md`]
        }),
      ]
    : []
  if (
    config.edition !== undefined &&
    conflictingPublicationFile([editionDescriptorFilename], assets)
  ) {
    return yield* new ContentError({
      source: publicDir,
      detail: `${editionDescriptorFilename} is reserved for the edition descriptor.`,
    })
  }

  const conflict = conflictingPublicationFile(
    [
      "stato-site.json",
      inventoryFilename,
      ...(config.declarationCatalog === undefined ? [] : [declarationCatalogFilename]),
      ...Array.map(verification, ({ fileName }) => {
        return fileName
      }),
      ...markdownFiles,
    ],
    assets,
  )
  if (conflict) {
    return yield* new ContentError({
      source: publicDir,
      detail:
        conflict.toLowerCase().split("/")[0] === inventoryFilename
          ? `Rename the public asset ${conflict}; ${inventoryFilename} is reserved for the URL inventory.`
          : conflict.toLowerCase().split("/")[0] === declarationCatalogFilename
            ? `Rename the public asset ${conflict}; ${declarationCatalogFilename} is reserved for the declaration catalog.`
            : `Markdown output conflicts with ${conflict}. Rename the public asset or set markdownOutput: false.`,
    })
  }

  const navigation = config.navigation
  const directoryMetadata = isLegacyNavigation(navigation)
    ? undefined
    : navigation?.directoryMetadata
  const directoryNavigation =
    directoryMetadata === undefined
      ? []
      : Array.flatten(
          yield* Effect.forEach(
            [{ root: content, route: undefined }, ...mounted.mounts],
            ({ root, route }) => {
              return loadDirectoryNavigation(root, directoryMetadata, route)
            },
          ),
        )
  const metadataConflict = Array.findFirst(
    Object.values(
      Array.groupBy(directoryNavigation, (entry) => {
        return entry.directory.toLowerCase()
      }),
    ),
    (entries) => {
      return entries.length > 1
    },
  )

  if (Option.isSome(metadataConflict)) {
    const [first, second] = metadataConflict.value

    return yield* new ContentError({
      source: first.source,
      code: "stato.navigation-metadata",
      detail: `Navigation metadata for ${first.directory} also exists in ${second?.source}.`,
    })
  }

  const linkableAssets = [
    ...markdownFiles.map((file) => {
      return `/${file}`
    }),
    ...(config.search ? ["/search"] : []),
    ...(config.declarationCatalog === undefined ? [] : [`/${declarationCatalogFilename}`]),
    ...Array.map(assets, (asset) => {
      return `/${asset}`
    }),
    ...Array.map(generated.resources, (resource) => {
      return `/${resource.fileName}`
    }),
  ]

  const mountedAssets = yield* loadMountedAssets(
    pages,
    linkableAssets,
    [...assets, ...Object.keys(config.aliases)],
    development,
  )

  const index = yield* buildDocumentIndex(
    Array.map(pages, (page) => {
      return page.document
    }),
    {
      base: config.base,
      navigationTitles: config.navigationTitles,
      aliases: config.aliases,
      downloads: Object.fromEntries(
        Array.map(generated.resources, (resource) => {
          return [resource.owner, path.posix.basename(resource.fileName)]
        }),
      ),
      navigation: config.navigation,
      navigationSections: config.navigationSections,
      directoryNavigation,
      shortcuts: config.shortcuts,
      entryPoints: config.entryPoints,
      configurationSource: path.resolve(root, options.configFile ?? "stato.config.ts"),
      development,
      mountedAssets: mountedAssets.links,
      assets: linkableAssets,
    },
  )

  if (index.documents.length === 0) {
    return yield* new ContentError({
      source: root,
      detail:
        pages.length === 0
          ? "No Markdown or generated reference documents found."
          : "No published documentation pages remain. Publish at least one Markdown page or generated reference by setting draft: false. Use development preview to read drafts.",
    })
  }

  if (
    config.search &&
    (HashMap.has(index.byRoute, "/search/") ||
      Array.some(assets, (asset) => {
        return asset === "search" || asset.startsWith("search/")
      }))
  ) {
    return yield* new ContentError({
      source: root,
      detail:
        "The /search/ route is reserved while search is enabled. Set search: false to use it for content.",
    })
  }

  const catalog =
    config.declarationCatalog === undefined
      ? undefined
      : yield* publishDeclarationCatalog(
          config.declarationCatalog,
          index,
          config.base,
          {
            schema: generated.schemaDeclarations,
            http: generated.httpDeclarations,
            rpc: generated.rpcDeclarations,
            cli: generated.cliDeclarations,
            examples: sources.examples,
            programChecks: verified?.examples ?? [],
            authored,
          },
          root,
          content,
          config.references,
        )

  const discovery =
    catalog === undefined ? undefined : publishDeclarationDiscovery(catalog.catalog, config.base)
  if (discovery !== undefined) {
    const reserved = (file: string) => {
      return file.replace(/^\//u, "").toLowerCase().split("/")[0] === declarationDiscoveryDirectory
    }
    if (
      assets.some(reserved) ||
      index.documents.some(({ route }) => {
        return reserved(route)
      }) ||
      Object.keys(index.aliases.pages).some(reserved)
    ) {
      return yield* new ContentError({
        source: root,
        detail: `${declarationDiscoveryDirectory} is reserved for declaration discovery.`,
      })
    }
  }

  const reverseLinks =
    catalog === undefined
      ? HashMap.empty<string, DeclarationUses>()
      : declarationReverseLinks(catalog.catalog, index, config.base)

  if (config.search) {
    const reservedSearch = (file: string) => {
      return file.replace(/^\//u, "").toLowerCase().split("/")[0] === searchDirectory
    }

    if (
      assets.some(reservedSearch) ||
      index.documents.some(({ route }) => {
        return reservedSearch(route)
      }) ||
      Object.keys(index.aliases.pages).some(reservedSearch)
    ) {
      return yield* new ContentError({
        source: root,
        detail: `${searchDirectory} is reserved for search artifacts.`,
      })
    }
  }

  const searchPublication = config.search
    ? publishSearch(index, config.base, config.edition)
    : undefined
  const search =
    searchPublication !== undefined
      ? [
          {
            fileName: "search/index.html",
            html: yield* renderSearchPage(
              index,
              searchPublication,
              siteTitle,
              config.base,
              config.themePicker,
              identity,
              config.readerMessages,
              config.edition,
            ),
          },
        ]
      : []

  const css = yield* fileSystem.readFileString(
    fileURLToPath(import.meta.resolve("@stato/theme/style.css")),
  )

  const overrides = yield* Effect.forEach(config.styles, (file) => {
    return fileSystem.readFileString(path.resolve(root, file)).pipe(
      Effect.mapError((cause) => {
        return new ContentError({
          source: file,
          detail: `Cannot read configured styles: ${cause.message}`,
        })
      }),
    )
  })

  const artifacts = HashMap.fromIterable(
    Array.map(pages, (page) => {
      // Draft bodies are not emitted and may refer to other unpublished documents.
      return [
        page.document.id,
        development || !page.document.metadata.draft ? publishSchemaEmbeddings(page, index) : page,
      ] as const
    }),
  )

  const languageAlternates =
    config.editionAlternates === undefined
      ? undefined
      : yield* editionAlternates(
          root,
          config.editionAlternates,
          index,
          origin,
          config.base,
          config.edition,
        )

  const rendering = prepareRendering(index, {
    ...(languageAlternates === undefined ? {} : { languageAlternates }),
    siteTitle,
    identity,
    ...(config.edition === undefined ? {} : { edition: config.edition }),
    ...(config.readerMessages === undefined ? {} : { readerMessages: config.readerMessages }),
    base: config.base,
    search: config.search,
    markdownOutput: config.markdownOutput,
    enhanceContent: config.enhanceContent,
    themePicker: config.themePicker,
    ...(origin === undefined ? {} : { origin }),
    ...(socialImage === undefined ? {} : { socialImage }),
  })
  const directory = rendering.hasNavigationDirectory
    ? yield* Effect.gen(function* () {
        const reserved = (file: string) => {
          const relative = file.replace(/^\//, "")
          return relative === navigationDirectory || relative.startsWith(`${navigationDirectory}/`)
        }

        if (
          assets.some(reserved) ||
          index.documents.some(({ route }) => {
            return reserved(route)
          }) ||
          Object.keys(index.aliases.pages).some(reserved)
        ) {
          return yield* new ContentError({
            source: root,
            detail: `The /${navigationDirectory}/ route is reserved for browsing large manuals.`,
          })
        }

        return [
          {
            fileName: `${navigationDirectory}/index.html`,
            html: yield* renderNavigationDirectory(
              index.navigation,
              siteTitle,
              config.base,
              rendering.shared.home,
              config.readerMessages,
              config.edition?.locale,
            ),
          },
        ]
      })
    : []
  const previous = cache ? yield* Ref.get(cache) : undefined
  const reusable =
    previous && isDeepStrictEqual(previous.shared, rendering.shared) ? previous.pages : undefined

  const aliasOwners = HashSet.fromIterable(
    Array.map(Array.fromIterable(HashMap.values(index.aliases.pages)), (page) => {
      return page.id
    }),
  )
  const hidden = development && config.markdownOutput ? unpublishedMarkdown(index) : undefined
  const renderedPages = yield* Effect.forEach(index.documents, (document) => {
    const page = Option.getOrUndefined(HashMap.get(artifacts, document.id))

    if (!page) {
      return Effect.fail(
        new ContentError({
          source: document.source,
          detail: "The compiled document body is missing.",
        }),
      )
    }

    const input = rendering.page(
      document,
      page.body,
      HashSet.has(aliasOwners, document.id),
      config.markdownOutput && !hidden?.has(document.id),
      Option.getOrUndefined(HashMap.get(reverseLinks, `${config.base}${document.route.slice(1)}`)),
    )
    const saved = reusable && Option.getOrUndefined(HashMap.get(reusable, document.id))
    if (saved && isDeepStrictEqual(saved.input, input)) {
      return Effect.succeed(saved)
    }

    return Effect.gen(function* () {
      const html = yield* renderPreparedPage(input, rendering.shared)
      if (!input.markdownHref) {
        return { input, html }
      }
      const markdown = yield* Effect.try({
        try: () => {
          return pageMarkdown(
            document,
            page.body,
            identity.afterArticle,
            input.declarationUses,
            input.editionHref === undefined
              ? undefined
              : {
                  href: input.editionHref,
                  label: (config.readerMessages ?? englishReaderMessages).shell.otherEditions,
                },
            config.readerMessages?.references,
            config.readerMessages?.enhancements,
          )
        },
        catch: (cause) => {
          return new ContentError({
            source: document.source,
            detail: `Cannot serialize Markdown: ${cause}`,
          })
        },
      })
      return { input, html, markdown }
    })
  })

  if (cache) {
    yield* Ref.set(cache, {
      shared: rendering.shared,
      pages: HashMap.fromIterable(
        Array.map(renderedPages, (page) => {
          return [page.input.document.id, page] as const
        }),
      ),
    })
  }

  const output = Array.map(renderedPages, ({ input, html }) => {
    return { fileName: `${input.document.route.slice(1)}index.html`, html }
  })
  const aliases = pageAliasOutput(
    index.aliases,
    output,
    generated.resources,
    config.base,
    config.enhanceContent,
  )

  return {
    edition: config.edition,
    assets: [...output, ...aliases.pages, ...search, ...directory],
    notFoundHtml: yield* renderNotFoundPage(
      index,
      config.site.title,
      config.base,
      config.themePicker,
      config.search,
      identity,
      config.readerMessages,
      config.edition?.locale,
    ),
    search: config.search,
    mountedResources: mountedAssets.resources,
    resources: [
      {
        fileName: inventoryFilename,
        contentType: "application/json; charset=utf-8",
        content: `${JSON.stringify(urlInventoryFor(index, config.base, index.aliases.pages), null, 2)}\n`,
      },
      {
        fileName: "stato-site.json",
        contentType: "application/json; charset=utf-8",
        content: `${JSON.stringify(siteInformation(index, config.site, config.base, config.markdownOutput, catalog?.resource.fileName, discovery?.descriptor, development ? undefined : config.edition, searchPublication?.artifact), null, 2)}\n`,
      },
      ...(catalog === undefined ? [] : [catalog.resource]),
      ...(discovery?.resources ?? []),
      ...(searchPublication?.resources ?? []),
      ...verification,
      ...generated.resources,
      ...diagrams.resources,
      ...aliases.resources,
      ...(config.markdownOutput
        ? [
            {
              fileName: "llms.txt",
              contentType: "text/plain; charset=utf-8",
              content: discoveryIndex(
                siteTitle,
                renderedPages.flatMap((page) => {
                  return page.markdown === undefined ? [] : [page.input.document]
                }),
                config.base,
                origin,
                index.entryPoints,
                config.site.release,
              ),
            },
          ]
        : []),
      ...renderedPages.flatMap((page) => {
        return page.markdown === undefined
          ? []
          : [
              {
                fileName: `${page.input.document.route.slice(1)}index.md`,
                contentType: "text/markdown; charset=utf-8",
                content: page.markdown,
              },
            ]
      }),
      ...(config.themePicker ? [themeResource] : []),
      ...(config.site.url === undefined
        ? []
        : [
            {
              fileName: "sitemap.xml",
              content: sitemapFor(index, config.site.url, config.base),
              contentType: "application/xml; charset=utf-8",
            },
          ]),
    ],
    css: Array.join([css, ...overrides], "\n"),
    base: config.base,
    schemaExplorer:
      config.schemaExplorer === undefined ? undefined : path.resolve(root, config.schemaExplorer),
    httpApiExplorer:
      config.httpApiExplorer === undefined ? undefined : path.resolve(root, config.httpApiExplorer),
    index,
    dependencies: [...knownDependencies, ...sources.dependencies],
  }
})

export const compileSite = (
  root: string,
  options: StatoOptions = {},
  development = false,
  onDependencies: (paths: ReadonlyArray<string>) => void = () => {},
) => {
  return compileWithCache(root, options, development, onDependencies)
}

export type Snapshot = Effect.Success<ReturnType<typeof compileSite>>
