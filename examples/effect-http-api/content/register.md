---
title: Register a reader
description: Issue a library card using the name the reader wants printed on it.
---

Send the reader's display name to [POST /readers](@ref/http-api:CatalogApi#post-readers). A successful registration returns an empty response. The display name below is the one the library will print on the card.

```json source="requests/register-reader.json" verify="@ref/schema:RegisterReader"
```

## Request fields

::Schema{ref="schema:RegisterReader" explore="true"}

[Open the field reference](@ref/schema:RegisterReader) or [download the OpenAPI contract](/reference/catalog-api/openapi.json).
