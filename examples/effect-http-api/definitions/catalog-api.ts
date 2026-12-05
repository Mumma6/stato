import { Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiSchema, OpenApi } from "effect/http-api"

export const Book = Schema.Struct({
  title: Schema.String,
  author: Schema.String,
  category: Schema.Literals(["fiction", "nonfiction"]),
}).annotate({ identifier: "Book", description: "A book available in the catalog." })

export const RegisterReader = Schema.Struct({
  name: Schema.String.check(Schema.isMinCodePoints(2)).annotate({
    description: "The display name printed on the library card.",
  }),
}).annotate({ identifier: "RegisterReader" })

export const CatalogUnavailable = Schema.Struct({
  message: Schema.String,
})
  .annotate({ identifier: "CatalogUnavailable", description: "The catalog is unavailable." })
  .pipe(HttpApiSchema.status(503))

export const CatalogApi = HttpApi.make("book-catalog")
  .add(
    HttpApiGroup.make("catalog").add(
      HttpApiEndpoint.post("registerReader", "/readers", {
        payload: RegisterReader,
        success: HttpApiSchema.NoContent,
      }).annotateMerge(OpenApi.annotations({ summary: "Register a reader" })),
      HttpApiEndpoint.get("listBooks", "/books", {
        query: { category: Schema.optionalKey(Schema.Literals(["fiction", "nonfiction"])) },
        success: Schema.Array(Book),
        error: CatalogUnavailable,
      }).annotateMerge(OpenApi.annotations({ summary: "List catalog books" })),
    ),
  )
  .annotateMerge(OpenApi.annotations({ title: "Book Catalog API", version: "1.0.0" }))
