import { useParams } from "@solidjs/router"
import { createMemo } from "solid-js"
import { getNote } from "../../apps/solid/notes.ts"

export const Title = () => {
  const params = useParams<{ id: string }>()
  const note = createMemo(() => getNote(Number(params.id)))
  return <h1>{note().titel}</h1>
}
