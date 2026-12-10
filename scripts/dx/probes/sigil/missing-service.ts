import { Context, Effect } from "effect"
import { render } from "sigil/dom"
import { Route, Router, RouterView, History } from "sigil/router"

class Notes extends Context.Service<
  Notes,
  { readonly title: Effect.Effect<string> }
>()("dx/Notes") {}

const root = Route.root({ loader: () => Notes.use((notes) => notes.title) })
const router = Router.make({ root, history: History.memory("/") })
export const app = render(RouterView({ router }), document.body)
