import { Schema } from "effect"

export const message = Schema.Trim.check(Schema.isNonEmpty())
export const template = (name: string) => {
  const marker = `{${name}}`

  return message.check(
    Schema.makeFilter(
      (value) => {
        return value.split(marker).length === 2 && !/[{}]/u.test(value.replace(marker, ""))
      },
      { expected: `a message with one ${marker} placeholder` },
    ),
  )
}

export const readerMessage = (template: string, name: string, value: string) => {
  return template.replace(`{${name}}`, () => {
    return value
  })
}
