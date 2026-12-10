import { render } from "@solidjs/web"
import { createContext, useContext } from "solid-js"

const Notes = createContext<{ readonly title: string }>()

const Title = () => <h1>{useContext(Notes)?.title}</h1>

render(() => <Title />, document.body)
