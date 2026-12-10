import { useMatch } from "sigil/router"
import { noteRoute } from "../../apps/sigil/routes.tsx"

export const Title = () => {
  const note = useMatch(noteRoute)
  return <h1>{() => note.data().titel}</h1>
}
