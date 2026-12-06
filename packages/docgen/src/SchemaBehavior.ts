import { Array, Match, type SchemaAST } from "effect"

/** Describe where a wire projection leaves runtime behavior unobserved, without reading callbacks. */
export const hasOpaqueSchemaBehavior = (root: SchemaAST.AST) => {
  const inspected = new WeakSet<SchemaAST.AST>()
  const visit = (node: SchemaAST.AST, depth: number): boolean => {
    if (depth >= 32 || node.encoding !== undefined) {
      return true
    }
    if (inspected.has(node)) {
      return false
    }

    inspected.add(node)
    const children = Match.value(node).pipe(
      Match.tag("Declaration", "Suspend", () => {
        return undefined
      }),
      Match.tag("Objects", (node) => {
        return [
          ...Array.map(node.propertySignatures, ({ type }) => {
            return type
          }),
          ...Array.flatMap(node.indexSignatures, ({ parameter, type }) => {
            return [parameter, type]
          }),
        ]
      }),
      Match.tag("Arrays", (node) => {
        return [...node.elements, ...node.rest]
      }),
      Match.tag("Union", (node) => {
        return node.types
      }),
      Match.orElse((): ReadonlyArray<SchemaAST.AST> => {
        return []
      }),
    )

    return (
      children === undefined ||
      Array.some(children, (child) => {
        return visit(child, depth + 1)
      })
    )
  }

  return visit(root, 0)
}
