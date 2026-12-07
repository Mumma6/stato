/** Stable selected-definition identity, independent of source file, title and route. */
export const referenceIdentity = (
  kind: "schema" | "http-api" | "rpc" | "cli" | "openapi",
  name: string,
) => {
  return `${kind}:${encodeURIComponent(name)}`
}
