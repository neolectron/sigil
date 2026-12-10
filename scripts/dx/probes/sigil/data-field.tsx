import { Route } from "sigil/router"
import { noteRoute } from "../../apps/sigil/routes.tsx"

export const page = Route.page(noteRoute, (note) => (
  <h1>{() => note.data().titel}</h1>
))
