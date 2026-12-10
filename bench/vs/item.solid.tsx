/** @jsxImportSource @solidjs/web */
import { useParams, useSearchParams } from "@solidjs/router"
import { createMemo } from "solid-js"
import { getItem, paths } from "./router.solid.tsx"

export default function ItemPage() {
  const params = useParams(paths.items)
  const [search] = useSearchParams(paths.items(Number(params.id)))
  const item = createMemo(() => getItem(Number(params.id)))
  return (
    <section>
      <h1>{item().title}</h1>
      <p>tab {search.tab}</p>
    </section>
  )
}
