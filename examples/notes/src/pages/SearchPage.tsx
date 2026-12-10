import { For } from "sigil/dom"
import { Link, useMatch } from "sigil/router"
import { noteRoute, searchRoute } from "../routes.tsx"

export default function SearchPage() {
  const match = useMatch(searchRoute)
  return (
    <section>
      <h1>Search</h1>
      <input
        value={() => match.search().q}
        placeholder="Filter titles"
        onInput={(event) =>
          match.setSearch(
            () => ({ q: (event.target as HTMLInputElement).value, page: 1 }),
            { replace: true },
          )
        }
      />
      <p class="muted">
        {() => `page ${match.search().page} · ${match.data().length} result(s)`}
      </p>
      <ul>
        <For
          each={match.data}
          key={(note) => note.id}
          fallback={<li>No match.</li>}
        >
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
        onClick={() => match.setSearch((search) => ({ page: search.page + 1 }))}
      >
        Next page
      </button>
    </section>
  )
}
