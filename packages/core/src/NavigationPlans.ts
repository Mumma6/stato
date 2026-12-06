import { Array, Data, HashMap, HashSet, Option } from "effect"
import type { Document } from "./Document.js"
import type { Diagnostic } from "./DocumentIndex.js"
import type { DirectoryNavigation, NavigationItem } from "./NavigationConfig.js"

export type Placement = Data.TaggedEnum<{
  Page: { readonly document: Document }
  Directory: { readonly route: string }
  Section: {
    readonly title: string
    readonly collapsed: boolean
    readonly items: ReadonlyArray<Placement>
  }
}>

const Placement = Data.taggedEnum<Placement>()

export interface NavigationPlan {
  readonly items: ReadonlyArray<Placement>
  readonly index?: Document
  readonly curated: boolean
}

export interface SelectionState {
  readonly pages: HashSet.HashSet<string>
  readonly directories: HashSet.HashSet<string>
  readonly diagnostics: ReadonlyArray<Diagnostic>
}

interface SelectionContext {
  readonly candidates: ReadonlyArray<Document>
  readonly published: HashSet.HashSet<string>
  readonly directories: HashSet.HashSet<string>
}

export const navigationDiagnostic = (
  source: string,
  field: string,
  target: string,
  detail: string,
): Diagnostic => {
  return { kind: "navigation", source: `${source}:${field}`, target, detail }
}

export const resolveNavigationPage = (
  context: Pick<SelectionContext, "candidates" | "published">,
  scope: string,
  target: string,
  source: string,
  field: string,
  mountRoot?: string,
): { readonly document?: Document; readonly diagnostic?: Diagnostic } => {
  const reference = target.startsWith("@ref/") ? target.slice(5) : undefined
  const route =
    target.startsWith("/") || reference !== undefined
      ? target
      : target === "index"
        ? scope
        : `${scope}${target}/`
  const matches = Array.filter(context.candidates, (document) => {
    if (reference !== undefined) {
      return document.reference === reference
    }

    return (
      document.route === route &&
      (mountRoot === undefined || target.startsWith("/") || document.mount?.root === mountRoot)
    )
  })
  const document = matches[0]

  if (matches.length > 1) {
    return {
      diagnostic: navigationDiagnostic(
        source,
        field,
        target,
        "This selection is ambiguous. Give the documents unique routes and reference identities.",
      ),
    }
  }

  if (document === undefined) {
    return {
      diagnostic: navigationDiagnostic(
        source,
        field,
        target,
        `No document matches ${route}. Select a canonical route, a local page name, or an @ref/ identity. Use { "directory": "name" } for a subtree.`,
      ),
    }
  }

  if (!HashSet.has(context.published, document.id)) {
    return {
      diagnostic: navigationDiagnostic(
        source,
        field,
        target,
        "The selected document is a draft and is not published. Publish it or remove the selection.",
      ),
    }
  }

  return { document }
}

const claimPage = (
  state: SelectionState,
  context: SelectionContext,
  scope: string,
  target: string,
  source: string,
  field: string,
  mountRoot?: string,
): readonly [SelectionState, Document | undefined] => {
  const { document, diagnostic } = resolveNavigationPage(
    context,
    scope,
    target,
    source,
    field,
    mountRoot,
  )

  if (diagnostic !== undefined) {
    return [{ ...state, diagnostics: [...state.diagnostics, diagnostic] }, undefined]
  }

  if (document === undefined) {
    return [state, undefined]
  }

  if (HashSet.has(state.pages, document.id)) {
    return [
      {
        ...state,
        diagnostics: [
          ...state.diagnostics,
          navigationDiagnostic(
            source,
            field,
            target,
            "This document is already selected in navigation; each page may appear once.",
          ),
        ],
      },
      undefined,
    ]
  }

  return [{ ...state, pages: HashSet.add(state.pages, document.id) }, document]
}

interface PlanSource {
  readonly route: string
  readonly source: string
  readonly metadata: DirectoryNavigation
  readonly field: string
  readonly legacy?: boolean
  readonly mountRoot?: string
}

export const planNavigation = (scopes: ReadonlyArray<PlanSource>, context: SelectionContext) => {
  const select = (
    items: ReadonlyArray<NavigationItem>,
    scope: PlanSource,
    field: string,
    state: SelectionState,
  ): readonly [SelectionState, ReadonlyArray<Placement>] => {
    const [claimed, placements] = Array.mapAccum(
      items,
      state,
      (state, item, position): readonly [SelectionState, ReadonlyArray<Placement>] => {
        const fieldPath =
          scope.legacy && field === "navigation.items"
            ? `navigation[${position}]`
            : `${field}[${position}]`

        if (typeof item === "string") {
          const [claimed, document] = claimPage(
            state,
            context,
            scope.route,
            item,
            scope.source,
            fieldPath,
            scope.mountRoot,
          )

          return [claimed, document === undefined ? [] : [Placement.Page({ document })]] as const
        }

        if ("section" in item) {
          const [claimed, items] = select(
            item.items,
            scope,
            `${fieldPath}.${scope.legacy ? "pages" : "items"}`,
            state,
          )

          return [
            claimed,
            [Placement.Section({ title: item.section, collapsed: item.collapsed ?? true, items })],
          ] as const
        }

        const route = `${scope.route}${item.directory}/`
        const problem = HashSet.has(state.directories, route)
          ? "This directory is already selected in navigation."
          : !HashSet.has(context.directories, route) ||
              (scope.mountRoot !== undefined &&
                !Array.some(context.candidates, (document) => {
                  return (
                    document.mount?.root === scope.mountRoot &&
                    document.route.startsWith(route) &&
                    HashSet.has(context.published, document.id)
                  )
                }))
            ? `No published subtree exists at ${route}. Use the name of a child directory containing published pages.`
            : undefined

        if (problem !== undefined) {
          const diagnostic = navigationDiagnostic(
            scope.source,
            `${fieldPath}.directory`,
            item.directory,
            problem,
          )

          return [{ ...state, diagnostics: [...state.diagnostics, diagnostic] }, []] as const
        }

        return [
          { ...state, directories: HashSet.add(state.directories, route) },
          [Placement.Directory({ route })],
        ] as const
      },
    )

    return [claimed, Array.flatten(placements)]
  }

  const initial: SelectionState & { readonly plans: HashMap.HashMap<string, NavigationPlan> } = {
    plans: HashMap.empty(),
    pages: HashSet.empty(),
    directories: HashSet.empty(),
    diagnostics: [],
  }

  return Array.reduce(scopes, initial, (state, scope) => {
    const index = scope.metadata.index
    const [withIndex, indexPage] =
      typeof index === "string"
        ? claimPage(
            state,
            context,
            scope.route,
            index,
            scope.source,
            `${scope.field}index`,
            scope.mountRoot,
          )
        : ([state, undefined] as const)
    const [claimed, items] = select(
      scope.metadata.items ?? [],
      scope,
      `${scope.field}items`,
      withIndex,
    )

    return {
      ...claimed,
      plans: HashMap.set(state.plans, scope.route, {
        items,
        curated: scope.metadata.items !== undefined,
        ...(indexPage === undefined ? {} : { index: indexPage }),
      }),
    }
  })
}

export const planFor = (plans: HashMap.HashMap<string, NavigationPlan>, route: string) => {
  return Option.getOrUndefined(HashMap.get(plans, route))
}
