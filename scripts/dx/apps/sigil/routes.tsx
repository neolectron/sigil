import { Schema } from "effect"
import { Link, Outlet, Route } from "sigil/router"
import { getNote } from "./notes.ts"
import { NotePage } from "./NotePage.tsx"

export const rootRoute = Route.root({
  component: () => (
    <main>
      <Link to={noteRoute} params={{ id: 1 }}>
        Note 1
      </Link>
      <Outlet />
    </main>
  ),
})

export const indexRoute = Route.make(rootRoute, {
  path: "/",
  component: () => <p>Home</p>,
})

export const noteRoute = Route.make(rootRoute, {
  path: "notes/:id",
  params: { id: Schema.NumberFromString },
  loader: ({ params }) => getNote(params.id),
  component: NotePage,
})
