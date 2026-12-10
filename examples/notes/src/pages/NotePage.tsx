import { useMatch } from "sigil/router"
import { noteRoute } from "../routes.tsx"

export default function NotePage() {
  const note = useMatch(noteRoute)
  return (
    <div>
      <h1>{() => note.data().title}</h1>
      <p>{() => note.data().body || "Empty note."}</p>
    </div>
  )
}
