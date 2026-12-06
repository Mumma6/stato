import { Array, Data, HashMap, HashSet, Option, pipe, Result, Struct } from "effect"
import type { Document, DocumentLink } from "./Document.js"
import type { Diagnostic } from "./DocumentIndex.js"
import type { IndexOptions } from "./IndexOptions.js"
import { documentAnchorsFor } from "./PublicAnchors.js"

class InvalidTarget extends Data.TaggedError("InvalidTarget")<{ readonly message: string }> {}

/** Resolve segments before URL construction can erase escaping parent paths. */
const normalizePath = (path: string, parent: string) => {
  return pipe(
    Array.reduce(
      path.split("/"),
      Result.succeed<ReadonlyArray<string>>(
        path.startsWith("/") ? [] : Array.filter(parent.split("/"), Boolean),
      ),
      (state: Result.Result<ReadonlyArray<string>, InvalidTarget>, part) => {
        return state.pipe(
          Result.flatMap((parts) => {
            if (part === "" || part === ".") {
              return Result.succeed(parts)
            }

            if (part === "..") {
              return parts.length === 0
                ? Result.fail(new InvalidTarget({ message: "The target escapes the site root." }))
                : Result.succeed(Array.dropRight(parts, 1))
            }

            if (part.includes("\\") || /\p{Cc}/u.test(part)) {
              return Result.fail(new InvalidTarget({ message: "Invalid target path." }))
            }

            return Result.succeed(Array.append(parts, part))
          }),
        )
      },
    ),
    Result.map((parts) => {
      return `/${Array.join(parts, "/")}`
    }),
  )
}

interface ResolvedLink {
  readonly link: DocumentLink
  readonly diagnostics: ReadonlyArray<Diagnostic>
}

const decodeLinkTarget = (target: string) => {
  const hashAt = target.indexOf("#")

  const beforeHash = hashAt < 0 ? target : target.slice(0, hashAt)

  const queryAt = beforeHash.indexOf("?")

  const query = queryAt < 0 ? "" : beforeHash.slice(queryAt)

  return Result.try({
    try: () => {
      return {
        query,
        fragment: hashAt < 0 ? undefined : decodeURIComponent(target.slice(hashAt + 1)),
        path: decodeURIComponent(queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt)),
      }
    },
    catch: () => {
      return new InvalidTarget({ message: "Invalid target encoding." })
    },
  })
}

const sourceParentFor = (source: string) => {
  return `/${source.slice(0, source.lastIndexOf("/") + 1)}`
}

const linkSourceParent = (document: Document, link: DocumentLink) => {
  return sourceParentFor(link.partial?.sourcePath ?? document.mount?.sourcePath ?? document.source)
}

const linkRouteParent = (document: Document, link: DocumentLink) => {
  return link.partial === undefined
    ? document.route
    : `${document.mount?.route ?? "/"}${linkSourceParent(document, link).slice(1)}`.replace(
        /\/+/g,
        "/",
      )
}

const includeDetail = (link: DocumentLink, detail: string) => {
  return link.partial === undefined
    ? detail
    : `${detail} Include chain: ${link.partial.chain.join(" → ")}.`
}

export const resolveMountedAsset = (
  document: Document,
  link: DocumentLink,
  publicAssets: ReadonlyArray<string>,
) => {
  const mount = document.mount
  const target = link.partial?.target ?? link.target

  if (
    mount === undefined ||
    target === "" ||
    target.startsWith("/") ||
    target.startsWith("@ref/") ||
    /^[a-z][a-z\d+.-]*:/i.test(target)
  ) {
    return Result.succeed(undefined)
  }

  return Result.gen(function* () {
    const { path } = yield* decodeLinkTarget(target)

    if (
      path === "" ||
      path.startsWith("/") ||
      /\.md$/i.test(path) ||
      (!link.image && !/\.[^/]+$/.test(path))
    ) {
      return undefined
    }

    const publicPath = normalizePath(path, linkRouteParent(document, link))

    if (Result.isSuccess(publicPath) && Array.contains(publicAssets, publicPath.success)) {
      return undefined
    }

    const resolved = yield* normalizePath(path, linkSourceParent(document, link))

    return resolved.slice(1)
  })
}

export const resolveLink = (
  document: Document,
  input: DocumentLink,
  bySource: HashMap.HashMap<string, Document>,
  byRoute: HashMap.HashMap<string, Document>,
  options: IndexOptions,
  byReference: HashMap.HashMap<string, Document> = HashMap.empty(),
  resourceAliases: HashMap.HashMap<string, string> = HashMap.empty(),
): ResolvedLink => {
  const link = Struct.omit(input, ["documentId"])

  const target = link.partial?.target ?? link.target

  const diagnostic = (kind: Diagnostic["kind"], detail: string): Diagnostic => {
    return {
      kind,
      source: document.source,
      target,
      detail: includeDetail(link, detail),
    }
  }

  return Result.gen(function* () {
    if (/^(https?:|mailto:|tel:)/i.test(target) || target.startsWith("//")) {
      return { link: { ...link, href: target }, diagnostics: [] }
    }

    if (target.startsWith("@ref/")) {
      const separator = target.indexOf("#")
      const identity = target.slice(5, separator < 0 ? undefined : separator)
      const destination = HashMap.get(byReference, identity)

      if (link.image || Option.isNone(destination)) {
        return {
          link,
          diagnostics: [diagnostic("reference", `Unknown document reference ${identity}.`)],
        }
      }

      const resolved = resolveLink(
        document,
        {
          ...Struct.omit(link, ["partial"]),
          target: `${destination.value.route}${separator < 0 ? "" : target.slice(separator)}`,
        },
        bySource,
        byRoute,
        options,
        byReference,
        resourceAliases,
      )

      return {
        link: {
          ...link,
          ...(resolved.link.href === undefined ? {} : { href: resolved.link.href }),
          ...(resolved.link.documentId === undefined
            ? {}
            : { documentId: resolved.link.documentId }),
        },
        diagnostics: Array.map(resolved.diagnostics, (entry) => {
          return { ...entry, target, detail: includeDetail(link, entry.detail) }
        }),
      }
    }

    if (/^[a-z][a-z\d+.-]*:/i.test(target)) {
      return yield* Result.fail(new InvalidTarget({ message: "Unsupported URL scheme." }))
    }

    const decoded = yield* decodeLinkTarget(target)

    const mounted = options.mountedAssets?.pipe(
      HashMap.get(document.id),
      Option.flatMap(HashMap.get(`${link.image}:${link.target}`)),
      Option.getOrUndefined,
    )
    const suffix = `${decoded.query}${decoded.fragment === undefined ? "" : `#${encodeURIComponent(decoded.fragment)}`}`

    if (mounted !== undefined) {
      return { link: { ...link, href: `${options.base}${mounted}${suffix}` }, diagnostics: [] }
    }

    const markdown = decoded.path.endsWith(".md")

    const sourceParent = linkSourceParent(document, link)
    const parent = markdown ? sourceParent : linkRouteParent(document, link)

    const resolved =
      decoded.path === "" ? document.route : yield* normalizePath(decoded.path, parent)

    const route = `${resolved.replace(/\/$/, "")}/`

    const sourceKey = (resolved: string) => {
      return document.mount === undefined ? resolved.slice(1) : `${document.mount.root}${resolved}`
    }
    const destination = markdown
      ? HashMap.get(bySource, sourceKey(resolved))
      : HashMap.get(byRoute, route)

    if (link.image || Option.isNone(destination)) {
      const resource = Option.getOrElse(HashMap.get(resourceAliases, resolved), () => {
        return resolved
      })
      if (!Array.contains(options.assets ?? [], resource)) {
        const alternatives =
          !markdown && !link.image && /^[.]\.?\//.test(decoded.path)
            ? Array.flatMap(
                [
                  `${decoded.path.replace(/\/$/, "")}.md`,
                  `${decoded.path.replace(/\/$/, "")}/index.md`,
                ],
                (candidate) => {
                  return Result.match(normalizePath(candidate, sourceParent), {
                    onFailure: () => {
                      return []
                    },
                    onSuccess: (source) => {
                      const page = Option.getOrUndefined(HashMap.get(bySource, sourceKey(source)))

                      return page === undefined || page.metadata.draft
                        ? []
                        : [`${candidate}${suffix}`]
                    },
                  })
                },
              )
            : []
        const suggestion = alternatives.length === 1 ? alternatives[0] : undefined
        const baseMessage = `Resolved relative to the ${markdown ? "source file" : "public route"} as "${markdown ? resolved : route}". The target does not exist in published documents or public assets.`
        const issue = diagnostic(
          link.image || (/\.[^/]+$/.test(resolved) && !markdown) ? "asset" : "link",
          suggestion === undefined
            ? baseMessage
            : `${baseMessage} Use "${suggestion}" for the source-relative document.`,
        )

        return {
          link,
          diagnostics: [suggestion === undefined ? issue : { ...issue, suggestion }],
        }
      }

      return {
        link: { ...link, href: `${options.base}${resource.slice(1)}${suffix}` },
        diagnostics: [],
      }
    }

    const page = destination.value

    const anchors = HashSet.fromIterable(documentAnchorsFor(page))

    return {
      link: {
        ...link,
        documentId: page.id,
        href: `${options.base}${page.route.slice(1)}${suffix}`,
      },
      diagnostics: [
        ...(page.metadata.draft && !options.development
          ? [diagnostic("draft", `The target ${page.source} is a draft.`)]
          : []),
        ...(decoded.fragment && !HashSet.has(anchors, decoded.fragment)
          ? [diagnostic("anchor", `Anchor ${decoded.fragment} is missing from ${page.source}.`)]
          : []),
      ],
    }
  }).pipe(
    Result.match({
      onSuccess: (value) => {
        return value
      },
      onFailure: (error) => {
        return { link, diagnostics: [diagnostic("link", error.message)] }
      },
    }),
  )
}
