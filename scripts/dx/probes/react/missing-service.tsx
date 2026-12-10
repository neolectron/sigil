import { createContext, useContext } from "react"
import { createRoot } from "react-dom/client"

const Notes = createContext<{ readonly title: string } | null>(null)

const Title = () => <h1>{useContext(Notes)?.title}</h1>

createRoot(document.body).render(<Title />)
