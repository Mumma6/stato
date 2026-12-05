import { Array, HashMap, Option, Order, pipe, Schema } from "effect"
import type { Document } from "./Document.js"

export const NavigationEntry = Schema.Struct({
  title: Schema.String,
  route: Schema.optionalKey(Schema.String),
  depth: Schema.Number,
  group: Schema.optionalKey(Schema.String),
  directory: Schema.optionalKey(Schema.String),
})

export type NavigationEntry = typeof NavigationEntry.Type

export const navigationFor = (
  documents: ReadonlyArray<Document>,
  titles: Readonly<Record<string, string>> = {},
): ReadonlyArray<NavigationEntry> => {
  const routes = HashMap.fromIterable(
    Array.map(documents, (document) => {
      return [document.route, document] as const
    }),
  )

  const paths = pipe(
    documents,
    Array.flatMap(({ route }) => {
      const segments = Array.filter(route.split("/"), Boolean)

      return segments.length === 0
        ? []
        : Array.map(Array.range(1, segments.length), (length) => {
            return `/${Array.join(Array.take(segments, length), "/")}/`
          })
    }),
    Array.dedupe,
  )

  const walk = (parent: string, depth: number): ReadonlyArray<NavigationEntry> => {
    return pipe(
      paths,
      Array.filter((route) => {
        return (
          route.startsWith(parent) && Array.filter(route.split("/"), Boolean).length === depth + 1
        )
      }),
      Array.sort(
        Order.make((leftRoute: string, rightRoute: string) => {
          const leftOrder = pipe(
            HashMap.get(routes, leftRoute),
            Option.map((document) => {
              return document.metadata.order ?? Infinity
            }),
            Option.getOrElse(() => {
              return Infinity
            }),
          )

          const rightOrder = pipe(
            HashMap.get(routes, rightRoute),
            Option.map((document) => {
              return document.metadata.order ?? Infinity
            }),
            Option.getOrElse(() => {
              return Infinity
            }),
          )

          return Order.Number(
            leftOrder - rightOrder || leftRoute.localeCompare(rightRoute, "en"),
            0,
          )
        }),
      ),
      Array.flatMap((route) => {
        return [
          Option.match(HashMap.get(routes, route), {
            onNone: () => {
              return {
                title:
                  titles[route] ??
                  Array.last(Array.filter(route.split("/"), Boolean))
                    .pipe(
                      Option.getOrElse(() => {
                        return "Pages"
                      }),
                    )
                    .replace(/[-_]/g, " "),
                depth,
                directory: route,
              }
            },
            onSome: (document) => {
              return { title: titles[route] ?? document.metadata.title, route, depth }
            },
          }),
          ...walk(route, depth + 1),
        ]
      }),
    )
  }

  return [
    ...Option.match(HashMap.get(routes, "/"), {
      onNone: () => {
        return []
      },
      onSome: (home) => {
        return [{ title: titles["/"] ?? home.metadata.title, route: "/", depth: 0 }]
      },
    }),
    ...walk("/", 0),
  ]
}
