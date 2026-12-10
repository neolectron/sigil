import { h } from "sigil/dom"
import type { Route } from "sigil/router"
import type { itemRoute } from "./router.sigil.ts"

export default (item: Route.MatchHandle<typeof itemRoute>) =>
  h.section(
    h.h1(() => item.data().title),
    h.p(() => `tab ${item.search().tab}`),
  )
