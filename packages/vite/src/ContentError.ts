import { Data } from "effect"

export class ContentError extends Data.TaggedError("ContentError")<{
  readonly source: string
  readonly detail: string
  readonly code?: string
  readonly line?: number
}> {
  override get message() {
    return `${this.source}: ${this.detail}`
  }
}
