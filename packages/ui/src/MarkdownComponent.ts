import { Predicate, Schema } from "effect"
import type { Markdown } from "effect/ui/html"

export interface MarkdownComponent {
  readonly attributes: Markdown.IslandDefinition
  readonly render: (attributes: Readonly<Record<string, string>>) => string
}

/** Expand a trusted project component into Markdown during site compilation. */
export const defineMarkdownComponent = <S extends Markdown.IslandDefinition>(
  attributes: S,
  render: (properties: S["Type"]) => string,
): MarkdownComponent => {
  const decode = Schema.decodeUnknownSync(attributes)

  return {
    attributes,
    render: (properties) => {
      return render(decode(properties))
    },
  }
}

export const MarkdownComponents = Schema.Record(
  Schema.String,
  Schema.declare((input: unknown): input is MarkdownComponent => {
    return (
      Predicate.hasProperty(input, "attributes") &&
      Schema.isSchema(input.attributes) &&
      Predicate.hasProperty(input.attributes, "fields") &&
      Predicate.hasProperty(input, "render") &&
      Predicate.isFunction(input.render)
    )
  }),
)
