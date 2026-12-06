import * as path from "node:path"
import { ContentIslands } from "@stato/ui"
import { type MarkdownComponent, MarkdownComponents } from "@stato/ui/components"
import { Array, Effect, Schema } from "effect"
import { type Markdown, MarkdownParser } from "effect/ui/html"
import { type ConfigEnv, loadConfigFromFile } from "vite"
import { ContentError } from "./ContentError.js"

export const loadMarkdownComponents = Effect.fn("stato.loadMarkdownComponents")(function* (
  root: string,
  entry: string,
  env: ConfigEnv,
  onDependencies: (paths: ReadonlyArray<string>) => void,
) {
  const file = path.resolve(root, entry)
  const loaded = yield* Effect.tryPromise({
    try: () => {
      return loadConfigFromFile(env, file, root, "silent")
    },
    catch: (cause) => {
      return new ContentError({ source: file, detail: `Cannot load Markdown components: ${cause}` })
    },
  })

  if (!loaded) {
    return yield* new ContentError({ source: file, detail: "Missing Markdown component module." })
  }

  const dependencies = [file, ...loaded.dependencies]
  onDependencies(dependencies)
  const definitions = yield* Schema.decodeUnknownEffect(MarkdownComponents)(loaded.config).pipe(
    Effect.mapError((cause) => {
      return new ContentError({
        source: file,
        detail: `Invalid Markdown component: ${cause.message}`,
      })
    }),
  )

  for (const name of Object.keys(definitions)) {
    if (
      !/^[A-Z][A-Za-z0-9]*$/.test(name) ||
      Object.hasOwn(ContentIslands, name) ||
      name === "ProjectComponent" ||
      name === "Include"
    ) {
      return yield* new ContentError({
        source: file,
        detail: `Choose an unused PascalCase component name for "${name}".`,
      })
    }
  }

  return { definitions, dependencies }
})

export type ComponentRegistry = Readonly<Record<string, MarkdownComponent>>

export const componentIslands = (registry: ComponentRegistry) => {
  return {
    ...ContentIslands,
    ...Object.fromEntries(
      Object.entries(registry).map(([name, component]) => {
        return [name, component.attributes] as const
      }),
    ),
  }
}

/** Expand before index construction so every reader surface sees the same content. */
export const expandComponents = (
  blocks: ReadonlyArray<Markdown.Block>,
  registry: ComponentRegistry,
): ReadonlyArray<Markdown.Block> => {
  return blocks.map((block): Markdown.Block => {
    if (block._tag === "List") {
      return {
        ...block,
        items: Array.map(block.items, (item) => {
          return { ...item, blocks: expandComponents(item.blocks, registry) }
        }),
      }
    }

    if (block._tag === "Blockquote") {
      return { ...block, blocks: expandComponents(block.blocks, registry) }
    }

    if (block._tag !== "Island") {
      return block
    }

    const component = Object.hasOwn(registry, block.name) && registry[block.name]
    if (!component) {
      return { ...block, blocks: expandComponents(block.blocks, registry) }
    }

    try {
      if (block.blocks.length) {
        throw new Error("Use a standalone directive. This component takes attributes only.")
      }

      const markdown = component.render(block.attributes)
      if (typeof markdown !== "string") {
        throw new Error("The renderer must return a Markdown string.")
      }

      const document = MarkdownParser.parseMarkdown(markdown, { islands: ContentIslands })
      return {
        ...block,
        name: "ProjectComponent",
        attributes: { name: block.name },
        blocks: document.blocks,
      }
    } catch (cause) {
      throw new Error(
        `Cannot expand ${block.name}: ${cause instanceof Error ? cause.message : String(cause)}`,
        { cause },
      )
    }
  })
}
