import { type Bench, labels } from "./data.ts"

/** Hand-written DOM code: the baseline every framework is compared to. */
export const vanilla = (tbody: HTMLElement): Bench => {
  interface Row {
    readonly id: number
    label: string
    readonly tr: HTMLTableRowElement
    readonly a: HTMLAnchorElement
  }
  let rows: Array<Row> = []
  let selected: Row | undefined
  const template = document.createElement("tr")
  template.innerHTML =
    '<td class="col-md-1"></td><td class="col-md-4"><a></a></td><td class="col-md-1"><a><span class="glyphicon glyphicon-remove" aria-hidden="true"></span></a></td><td class="col-md-6"></td>'
  const make = (data: { readonly id: number; readonly label: string }): Row => {
    const tr = template.cloneNode(true) as HTMLTableRowElement
    const a = tr.children[1]!.firstChild as HTMLAnchorElement
    tr.firstChild!.textContent = String(data.id)
    a.textContent = data.label
    const row: Row = { id: data.id, label: data.label, tr, a }
    a.onclick = () => select(rows.indexOf(row))
    ;(tr.children[2]!.firstChild as HTMLAnchorElement).onclick = () =>
      remove(rows.indexOf(row))
    return row
  }
  const append = (count: number) => {
    const fragment = document.createDocumentFragment()
    for (const data of labels(count)) {
      const row = make(data)
      rows.push(row)
      fragment.append(row.tr)
    }
    tbody.append(fragment)
  }
  const clear = () => {
    tbody.textContent = ""
    rows = []
    selected = undefined
  }
  const select = (index: number) => {
    if (selected !== undefined) selected.tr.className = ""
    selected = rows[index]
    if (selected !== undefined) selected.tr.className = "danger"
  }
  const remove = (index: number) => {
    const [row] = rows.splice(index, 1)
    row?.tr.remove()
  }
  return {
    run: () => (clear(), append(1000)),
    runLots: () => (clear(), append(10000)),
    add: () => append(1000),
    update: () => {
      for (let i = 0; i < rows.length; i += 10) {
        const row = rows[i]!
        row.label += " !!!"
        row.a.textContent = row.label
      }
    },
    clear,
    swap: () => {
      if (rows.length < 999) return
      const a = rows[1]!
      const b = rows[998]!
      const afterB = b.tr.nextSibling
      tbody.insertBefore(b.tr, a.tr)
      tbody.insertBefore(a.tr, afterB)
      rows[1] = b
      rows[998] = a
    },
    select,
    remove,
  }
}
