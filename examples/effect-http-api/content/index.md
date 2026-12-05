---
title: Browse the book catalog
description: List books and filter the catalog by category.
---

Use [List catalog books](@ref/http-api:CatalogApi#get-books) to fetch the catalog. Set `category=fiction` to limit the response to fiction. Each result follows the [Book schema](@ref/schema:Book).

If the catalog is unavailable, the endpoint responds with [Catalog unavailable](@ref/schema:CatalogUnavailable) and HTTP status `503`.

To issue a library card, [register a reader](./register.md).

[Download the OpenAPI contract](/reference/catalog-api/openapi.json).
