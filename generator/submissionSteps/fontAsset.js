import path from "node:path"
import { fontDir, publishedFonts } from "../fonts.js"

export function prepare({ root, changed, node }) {
  const folders = new Set(changed.filter(file => /^public\/fonts\/.+\/textures\.json$/.test(file)).map(file => path.join(root, path.dirname(file))))
  if (!folders.size) return
  const list = publishedFonts(root)
  for (const font of list.filter(item => folders.has(fontDir(item, root)))) node("generator/thumbnails.js", font.id)
}
