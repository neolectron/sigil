import { type Child, h } from "sigil/dom"
import { useMatch } from "sigil/router"
import { itemRoute } from "./router.sigil.ts"

export default function ItemPage(): Child {
  const item = useMatch(itemRoute)
  return h.section(
    h.h1(() => item.data().title),
    h.p(() => `tab ${item.search().tab}`),
  )
}
