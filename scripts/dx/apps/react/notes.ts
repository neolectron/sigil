export const getNote = async (id: number) => {
  await new Promise((resolve) => setTimeout(resolve, 50))
  return { id, title: `Note ${id}` }
}
