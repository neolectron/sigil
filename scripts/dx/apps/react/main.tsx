import { RouterProvider } from "@tanstack/react-router"
import { createRoot } from "react-dom/client"
import { router } from "./routes.tsx"

createRoot(document.getElementById("app")!).render(
  <RouterProvider router={router} />,
)
