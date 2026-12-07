import type { ReaderMessages } from "@stato/core"
import type { SearchEdition, SearchFilters, SearchPartition } from "@stato/search"
import { Array } from "effect"
import type { Html } from "effect/ui/html"

export const SearchScopeControls = <Message>(
  html: Html.H<Message>,
  options: {
    readonly labels: ReaderMessages["search"]
    readonly edition?: SearchEdition | undefined
    readonly filters: SearchFilters
    readonly choices: ReadonlyArray<SearchPartition>
    readonly changed: (key: keyof SearchFilters, value: string) => Message
  },
) => {
  const { labels, edition, filters, choices, changed } = options
  const wider = filters.wider === "1"
  const field = (
    key: "package" | "section" | "release" | "locale",
    suggested: ReadonlyArray<string>,
  ) => {
    const id = `stato-search-${key}`
    const list = `${id}-values`
    const values = Array.dedupe(suggested)

    return html.div.class("stato-search-scope-field").children(
      html.label.attr("for", id).children(labels[key]),
      html.input
        .attrs({ id, type: "text", list: values.length === 0 ? undefined : list })
        .value(filters[key] ?? "")
        .on("change", ({ value }) => {
          return changed(key, value)
        }),
      values.length > 0 &&
        html.datalist.attr("id", list).children(
          Array.map(values, (value) => {
            return html.option.attr("value", value).children()
          }),
        ),
    )
  }

  return html.details
    .attrs({
      class: "stato-search-scope",
      open: Object.values(filters).some((value) => {
        return value !== undefined
      })
        ? ""
        : undefined,
    })
    .children(
      html.summary(labels.scope),
      edition &&
        html.p.children(html.bdi(`${edition.package} · ${edition.release} · ${edition.locale}`)),
      html.div.class("stato-search-filters").children(
        field(
          "package",
          Array.flatMap(choices, (choice) => {
            return choice.package === undefined ? [] : [choice.package]
          }),
        ),
        field(
          "section",
          Array.flatMap(choices, (choice) => {
            return choice.section === undefined ? [] : [choice.section]
          }),
        ),
        edition && field("release", [edition.release]),
        edition && field("locale", [edition.locale]),
      ),
      edition &&
        html.label.class("stato-search-wider").children(
          html.input
            .attr("type", "checkbox")
            .checked(wider)
            .on("change", changed("wider", wider ? "" : "1")),
          labels.wider,
        ),
    )
}
