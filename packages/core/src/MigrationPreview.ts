import { Array, HashMap, Option, Schema } from "effect"
import { ExternalHttpUrl } from "./ExternalHttpUrl.js"
import {
  baselinePages,
  compareUrlInventories,
  indexInventoryRoutes,
  publicInventoryRoute,
  type UrlBaseline,
  type UrlExceptions,
  type UrlFinding,
  type UrlInventory,
} from "./UrlInventory.js"

export const PreviewOrigin = ExternalHttpUrl.check(Schema.isPattern(/^https?:\/\/[^/?#]+\/?$/iu))

export const migrationPreviewFor = (
  previous: typeof UrlBaseline.Type,
  current: UrlInventory,
  exceptions: typeof UrlExceptions.Type = {},
  origin?: string,
  findings: ReadonlyArray<UrlFinding> = compareUrlInventories(previous, current, exceptions),
) => {
  const normalizedOrigin = origin?.replace(/\/$/u, "")
  const link = (address: string) => {
    return `${normalizedOrigin ?? ""}${address}`
  }
  const routeFor = (route: string) => {
    return publicInventoryRoute(current.base, route)
  }

  const exact = indexInventoryRoutes(current)
  const byAddress = HashMap.fromIterable(
    Array.map(findings, (finding) => {
      return [finding.address, finding] as const
    }),
  )
  const routes = Array.map(baselinePages(previous), ({ route, anchors }) => {
    const canonicalSpelling = route.endsWith("/") ? route : `${route}/`
    const page = Option.getOrUndefined(HashMap.get(exact, canonicalSpelling))
    const routeFinding = Option.getOrUndefined(HashMap.get(byAddress, route))
    const destination = page === undefined ? routeFinding?.suggestion : routeFor(page.route)

    return {
      address: route,
      preview: link(route),
      delivery:
        page === undefined
          ? "missing"
          : destination === canonicalSpelling
            ? "canonical"
            : "static-copy",
      ...(destination === undefined ? {} : { canonical: link(destination) }),
      ...(routeFinding?.exception === undefined ? {} : { exception: routeFinding.exception }),
      fragments: Array.map(
        Array.dedupe(
          Array.flatMap(anchors, ({ id, aliases }) => {
            return [id, ...aliases]
          }),
        ),
        (fragment) => {
          const finding = Option.getOrUndefined(HashMap.get(byAddress, `${route}#${fragment}`))
          const address = `${route}#${encodeURIComponent(fragment.toWellFormed())}`

          return {
            fragment,
            preview: link(address),
            status:
              finding === undefined
                ? "preserved"
                : finding.exception === undefined
                  ? "unresolved"
                  : "excepted",
            ...(finding?.exception === undefined ? {} : { exception: finding.exception }),
            ...(finding?.suggestion === undefined
              ? {}
              : { suggestedPreview: link(finding.suggestion) }),
          } as const
        },
      ),
    } as const
  })

  return {
    version: 1 as const,
    base: current.base,
    ...(normalizedOrigin === undefined ? {} : { origin: normalizedOrigin }),
    routes,
    aliases: Array.flatMap(current.pages, (page) => {
      return Array.map(page.aliases, (alias) => {
        return {
          preview: link(routeFor(alias)),
          canonical: link(routeFor(page.route)),
          delivery: "static-copy",
        } as const
      })
    }),
    httpRedirects: "verify-on-host" as const,
  }
}
