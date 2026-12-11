import { Context, Effect, Layer } from "effect"
import { render } from "sigil/dom"
import { History, Route, Router, RouterView } from "sigil/router"

class Notes extends Context.Service<
  Notes,
  { readonly title: Effect.Effect<string> }
>()("dx/Notes") {}

const root = Route.root({ loader: () => Notes.use((notes) => notes.title) })
const App = Layer.effectDiscard(render(RouterView(), document.body)).pipe(
  Layer.provide(
    Router.layer({ root, pages: [Route.page(root, (match) => match.data())] }),
  ),
  Layer.provide(History.layerMemory("/")),
)
export const app = Layer.launch(App).pipe(Effect.runFork)
