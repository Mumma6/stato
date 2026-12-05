import { assert, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { MarkdownParser } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { TestHost } from "effect/ui/testing"
import {
  ContentIslands,
  ContentPanel,
  ContentTabs,
  ContentTabsProperties,
  EmbeddedSchema,
} from "../src/index.js"

it.effect(
  "keeps embedded reading and canonical links when tabs mount from serialized browser props",
  () => {
    return Effect.gen(function* () {
      const schema = new EmbeddedSchema({
        identity: "schema:User",
        document: {
          id: "schema:user",
          reference: "schema:User",
          source: "references.ts#User",
          route: "/user/",
          metadata: { title: "User" },
          headings: [{ id: "overview", text: "Overview", level: 2 }],
          links: [],
          text: "User fields",
        },
        reference: {
          side: "encoded",
          limitations: [],
          sections: [
            {
              title: "Overview",
              type: "{ name: string }",
              description: "User fields",
              constraints: [],
              targets: [],
              fields: [
                {
                  name: "name",
                  type: "string",
                  required: true,
                  description: "A visible field",
                  constraints: [],
                  targets: [],
                },
              ],
            },
          ],
        },
      })
      const panel = (title: string, markdown: string) => {
        return new ContentPanel({
          title,
          body: MarkdownParser.parseMarkdown(markdown, { islands: ContentIslands }),
          document: {
            id: title,
            source: "guide.md",
            route: "/guide/",
            metadata: { title },
            headings: [],
            links: [{ target: "@ref/schema:User", image: false, href: "/docs/user/" }],
            text: title,
          },
        })
      }
      const codec = Schema.fromJsonString(ContentTabsProperties)
      const serialized = Schema.encodeSync(codec)({
        label: "Schema examples",
        highlights: [],
        embeddings: [schema],
        panels: [
          panel("Guide", "Choose a tab."),
          panel("Definition", '::Schema{ref="schema:User"}'),
        ],
      })
      const properties = yield* Schema.decodeUnknownEffect(codec)(serialized)
      assert.strictEqual(properties.embeddings?.[0]?.reference.sections[0]?.fields[0]?.name, "name")
      const play = yield* HtmlPlay.make(ContentTabs, properties)

      yield* play.click(HtmlLocator.role("tab", { name: "Definition" }))
      yield* play
        .expect(HtmlLocator.role("link", { name: "User" }))
        .toHaveAttribute("href", "/docs/user/")
      yield* play.keydown(HtmlLocator.role("tab", { name: "Definition" }), "Home")
      yield* play
        .expect(HtmlLocator.role("tab", { name: "Guide" }))
        .toHaveAttribute("aria-selected", "true")
    }).pipe(Effect.provide(TestHost.layer()))
  },
)
