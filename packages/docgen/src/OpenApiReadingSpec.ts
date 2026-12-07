export interface WireParameter {
  readonly name: string
  readonly in: string
  readonly schema: unknown
  readonly required?: boolean
  readonly description?: string
}

export type WireMedia = Readonly<Record<string, { readonly schema?: unknown }>>

interface WireResponse {
  readonly description: string
  readonly content?: WireMedia
  readonly headers?: object
}

export interface WireOperation {
  readonly operationId: string
  readonly parameters?: ReadonlyArray<WireParameter>
  readonly responses: Readonly<Record<string, WireResponse>>
  readonly tags?: ReadonlyArray<string>
  readonly security?: ReadonlyArray<object>
  readonly requestBody?: { readonly content: WireMedia; readonly required?: boolean }
  readonly description?: string
  readonly summary?: string
  readonly deprecated?: boolean
}

export const standardMethods = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
] as const

export type WirePathItem = Partial<
  Readonly<Record<(typeof standardMethods)[number], WireOperation>>
> & {
  readonly $ref?: string
  readonly parameters?: ReadonlyArray<WireParameter>
  readonly "x-oai-additionalOperations"?: Readonly<Record<string, WireOperation | undefined>>
}

export interface WireSpec {
  readonly info: { readonly version: string; readonly description?: string }
  readonly paths: Readonly<Record<string, WirePathItem>>
  readonly components?: {
    readonly schemas?: Readonly<Record<string, unknown>>
    readonly securitySchemes?: Readonly<Record<string, unknown>>
  }
  readonly security?: ReadonlyArray<object>
}
