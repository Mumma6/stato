import { Schema, Struct } from "effect"
import { CanonicalLocale } from "./Edition.js"
import { message, readerMessage, template } from "./MessageTemplates.js"
import {
  EnhancementMessageOptions,
  EnhancementMessages,
  englishEnhancementMessages,
  englishReferenceMessages,
  ReferenceMessageOptions,
  ReferenceMessages,
} from "./ReferenceMessages.js"

export { readerMessage } from "./MessageTemplates.js"

const shell = Schema.Struct({
  skipToContent: message,
  siteHome: template("site"),
  shortcuts: message,
  docs: message,
  docsFor: template("title"),
  documentation: message,
  search: message,
  searchDocumentation: message,
  otherEditions: message,
  editGuide: message,
  viewSource: message,
  viewMarkdown: message,
  preview: message,
  builtWithStato: message,
  mainBranchPreview: message,
})
const navigation = Schema.Struct({
  browse: message,
  pages: message,
  sections: message,
  onThisPage: message,
  breadcrumbs: message,
  reading: message,
  previous: message,
  next: message,
})
const searchText = Schema.Struct({
  back: message,
  description: message,
  label: message,
  placeholder: message,
  browseWithoutFilter: message,
  noScript: message,
  noResults: message,
  loading: message,
  failed: message,
  retry: message,
  scope: message,
  package: message,
  section: message,
  release: message,
  locale: message,
  wider: message,
  unavailable: message,
  showingFirst: template("limit"),
  matched: template("term"),
})
const count = template("count")
const plural = Schema.Struct({
  one: count,
  other: count,
  zero: Schema.optionalKey(count),
  two: Schema.optionalKey(count),
  few: Schema.optionalKey(count),
  many: Schema.optionalKey(count),
})
const counts = {
  results: Schema.optionalKey(plural),
  closeMatches: Schema.optionalKey(plural),
}
const notFound = Schema.Struct({
  title: message,
  badge: message,
  heading: message,
  explanation: message,
  back: message,
})

export const ReaderMessages = Schema.Struct({
  locale: CanonicalLocale,
  shell,
  navigation,
  search: Schema.Struct({ ...searchText.fields, ...counts }),
  notFound,
  references: ReferenceMessages,
  enhancements: EnhancementMessages,
})
export type ReaderMessages = typeof ReaderMessages.Type

const optional = Struct.map(Schema.optionalKey)
export const ReaderMessageOptions = Schema.Struct({
  locale: CanonicalLocale,
  shell: Schema.optionalKey(shell.mapFields(optional)),
  navigation: Schema.optionalKey(navigation.mapFields(optional)),
  search: Schema.optionalKey(
    Schema.Struct({
      ...searchText.mapFields(optional).fields,
      ...counts,
    }),
  ),
  notFound: Schema.optionalKey(notFound.mapFields(optional)),
  references: Schema.optionalKey(ReferenceMessageOptions),
  enhancements: Schema.optionalKey(EnhancementMessageOptions),
})

export const englishReaderMessages: ReaderMessages = {
  locale: "en",
  references: englishReferenceMessages,
  enhancements: englishEnhancementMessages,
  shell: {
    skipToContent: "Skip to content",
    siteHome: "{site} home",
    shortcuts: "Shortcuts",
    docs: "Docs",
    docsFor: "Documentation: {title}",
    documentation: "Documentation",
    search: "Search",
    searchDocumentation: "Search documentation",
    otherEditions: "Other documentation editions",
    editGuide: "Edit this guide",
    viewSource: "View source",
    viewMarkdown: "View Markdown",
    preview: "Draft · Development preview",
    builtWithStato: "Built with Stato",
    mainBranchPreview: "Main branch preview",
  },
  navigation: {
    browse: "Browse docs",
    pages: "Documentation pages",
    sections: "Documentation sections",
    onThisPage: "On this page",
    breadcrumbs: "Breadcrumbs",
    reading: "Reading navigation",
    previous: "Previous",
    next: "Next",
  },
  search: {
    back: "Back to docs",
    description: "Guides and technical references, in one place.",
    label: "Search pages",
    placeholder: "Search documentation…",
    browseWithoutFilter: "Browse all pages below. Filtering requires JavaScript.",
    noScript: "Search filtering requires JavaScript. You can browse all pages below.",
    noResults: "No matching pages. Try a different word.",
    loading: "Loading search results…",
    failed: "Search data is unavailable. Try again or browse the pages below.",
    retry: "Retry search",
    scope: "Search scope",
    package: "Package",
    section: "Section",
    release: "Release",
    locale: "Language",
    wider: "Search other editions",
    unavailable: "No search index matches this scope.",
    showingFirst: "(showing the first {limit})",
    matched: "Matched “{term}”",
  },
  notFound: {
    title: "Page not found",
    badge: "404 · Page not found",
    heading: "This page could not be found.",
    explanation: "The address may have changed, or the page may no longer be available.",
    back: "Back to documentation",
  },
}

export const resolveReaderMessages = (
  options: typeof ReaderMessageOptions.Type,
): ReaderMessages => {
  return {
    locale: options.locale,
    shell: { ...englishReaderMessages.shell, ...options.shell },
    navigation: { ...englishReaderMessages.navigation, ...options.navigation },
    search: { ...englishReaderMessages.search, ...options.search },
    notFound: { ...englishReaderMessages.notFound, ...options.notFound },
    references: { ...englishReferenceMessages, ...options.references },
    enhancements: { ...englishEnhancementMessages, ...options.enhancements },
  }
}

const englishCount = {
  results: { one: "{count} result", other: "{count} results" },
  closeMatches: { one: "{count} close match", other: "{count} close matches" },
} satisfies Record<"results" | "closeMatches", typeof plural.Type>

export const searchCountMessage = (
  messages: ReaderMessages,
  kind: "results" | "closeMatches",
  count: number,
) => {
  const custom = messages.search[kind]
  const forms: typeof plural.Type = custom ?? englishCount[kind]
  const category =
    count === 0 && forms.zero !== undefined
      ? "zero"
      : new Intl.PluralRules(custom === undefined ? "en" : messages.locale).select(count)
  const formatted = new Intl.NumberFormat(messages.locale).format(count)

  return readerMessage(forms[category] ?? forms.other, "count", formatted)
}
