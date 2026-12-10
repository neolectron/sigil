import type { Route } from "sigil/router"
import { noteRoute } from "../routes.tsx"

export default function NotePage(note: Route.MatchHandle<typeof noteRoute>) {
  return (
    <div>
      <h1>{() => note.data().title}</h1>
      <p>{() => note.data().body || "Empty note."}</p>
    </div>
  )
}
