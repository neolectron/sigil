import { Effect } from "effect"

export const getNote = (id: number) =>
  Effect.succeed({ id, title: `Note ${id}` }).pipe(Effect.delay("50 millis"))
