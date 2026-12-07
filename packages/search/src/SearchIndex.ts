import { type DocumentIndex, Heading } from "@stato/core"
import { Array, Schema } from "effect"

export class SearchHeading extends Schema.Class<SearchHeading>("SearchHeading")({
  title: Schema.String,
  url: Schema.String,
  declarations: Heading.fields.declarations,
  text: Heading.fields.searchText,
}) {}

export class SearchEntry extends Schema.Class<SearchEntry>("SearchEntry")({
  id: Schema.String,
  title: Schema.String,
  description: Schema.String,
  url: Schema.String,
  text: Schema.String,
  headings: Schema.Array(SearchHeading),
  symbols: Schema.optionalKey(Schema.Array(Schema.String)),
}) {}

/** Only consume the published index; never rediscover or import original sources. */
export const createSearchIndex = (
  index: DocumentIndex,
  base: string,
): ReadonlyArray<SearchEntry> => {
  return Array.map(index.documents, (document) => {
    const url = `${base}${document.route.slice(1)}`

    return new SearchEntry({
      id: document.id,
      title: document.metadata.title,
      description: document.metadata.description ?? "",
      url,
      text: document.text,
      ...(document.symbols === undefined ? {} : { symbols: document.symbols }),
      headings: Array.map(document.headings, (heading) => {
        return new SearchHeading({
          title: heading.text,
          ...(heading.searchText === undefined ? {} : { text: heading.searchText }),
          ...(heading.declarations === undefined ? {} : { declarations: heading.declarations }),
          url: `${url}#${encodeURIComponent(heading.id)}`,
        })
      }),
    })
  })
}
