import { Effect } from "effect"
import { For } from "sigil/dom"
import { Link, Outlet, type Route, useRouter } from "sigil/router"
import { action } from "sigil/signal"
import { Notes } from "../Notes.ts"
import { noteRoute, notesRoute } from "../routes.tsx"
import { styles } from "../styles.ts"

export default Effect.fnUntraced(function* (
  notes: Route.MatchHandle<typeof notesRoute>,
) {
  const router = useRouter()
  const create = yield* action((title: string) =>
    Notes.use((service) => service.create(title)).pipe(
      Effect.tap(() => Effect.sync(() => router.invalidate())),
    ),
  )
  return (
    <div class={styles.split}>
      <aside>
        <ul class={styles.list}>
          <For each={notes.data} key={(note) => note.id}>
            {(note) => (
              <li>
                <Link
                  class={styles.link}
                  to={noteRoute}
                  params={{ id: note.id }}
                >
                  {note.title}
                </Link>
              </li>
            )}
          </For>
        </ul>
        <button
          class={styles.button}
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
})
