import { Effect } from "effect"
import { For } from "sigil/dom"
import { Link, Outlet, useMatch, useRouter } from "sigil/router"
import { action } from "sigil/signal"
import { Notes } from "../Notes.ts"
import { noteRoute, notesRoute } from "../routes.tsx"

export default function NotesLayout() {
  const notes = useMatch(notesRoute)
  const router = useRouter()
  const create = action((title: string) =>
    Notes.use((service) => service.create(title)).pipe(
      Effect.tap(() => Effect.sync(() => router.invalidate())),
    ),
  )
  return (
    <div class="split">
      <aside>
        <ul>
          <For each={notes.data} key={(note) => note.id}>
            {(note) => (
              <li>
                <Link to={noteRoute} params={{ id: note.id }}>
                  {note.title}
                </Link>
              </li>
            )}
          </For>
        </ul>
        <button
          disabled={create.pending}
          onClick={() => create.run(`Note ${notes.data().length + 1}`)}
        >
          {() => (create.pending() ? "Adding…" : "Add note")}
        </button>
      </aside>
      <article>
        <Outlet />
      </article>
    </div>
  )
}
