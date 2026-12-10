import { Context, Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { History, Route, Router, RouterView } from "sigil/router"

class Notes extends Context.Service<
  Notes,
  { readonly title: Effect.Effect<string> }
>()("dx/Notes") {}

const root = Route.root({ loader: () => Notes.use((notes) => notes.title) })
const App = Layer.effectDiscard(
  Effect.gen(function* () {
    const router = yield* Router.make({
      root,
      history: History.memory("/"),
      pages: [Route.page(root, (match) => match.data())],
    })
    yield* render(RouterView({ router }), document.body)
  }),
)
export const app = Layer.launch(App).pipe(Effect.runFork)
