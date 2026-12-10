import { getRouteApi } from "@tanstack/react-router"
import { createElement as e } from "react"

const route = getRouteApi("/items/$id")

export default function ItemPage() {
  const item = route.useLoaderData()
  const { tab } = route.useSearch()
  return e(
    "section",
    null,
    e("h1", null, item.title),
    e("p", null, `tab ${tab}`),
  )
}
