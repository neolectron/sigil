import { getRouteApi } from "@tanstack/react-router"
import "../../apps/react/routes.tsx"

const route = getRouteApi("/notes/$id")

export const Title = () => {
  const note = route.useLoaderData()
  return <h1>{note.titel}</h1>
}
