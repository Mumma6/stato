import type { References } from "stato-docs/references"
import { Book, CatalogApi, CatalogUnavailable, RegisterReader } from "./definitions/catalog-api.js"

export default {
  apis: [
    {
      name: "CatalogApi",
      title: "Book Catalog API",
      route: "/reference/catalog-api/",
      api: CatalogApi,
      guide: "/",
    },
  ],
  schemas: [
    {
      name: "RegisterReader",
      title: "Reader registration",
      route: "/reference/reader-registration/",
      schema: RegisterReader,
      guide: "/register/",
    },
    { name: "Book", title: "Book", route: "/reference/book/", schema: Book },
    {
      name: "CatalogUnavailable",
      title: "Catalog unavailable",
      route: "/reference/catalog-unavailable/",
      schema: CatalogUnavailable,
    },
  ],
} satisfies References
