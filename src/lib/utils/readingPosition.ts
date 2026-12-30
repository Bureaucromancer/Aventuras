// Whatever a picture's status puts into the prose, from its caption to its buttons.
const PICTURES =
  '.inline-generated-image, .inline-image-placeholder, .inline-image-display, .picture-failed, .picture-note, button'

interface TextAnchor {
  node: Text
  /** Offset of the node's first visible character. */
  offset: number
  /** Visible characters of the entry's prose before that one. */
  position: number
}

/** The prose of an entry in reading order, one item per text node, without its pictures' captions. */
function* proseOf(entry: Element): Generator<TextAnchor> {
  let position = 0
  for (const prose of entry.querySelectorAll('.story-text')) {
    const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
      const offset = node.data.search(/\S/)
      if (offset === -1 || node.parentElement?.closest(PICTURES)) continue
      yield { node, offset, position }
      position += node.data.replace(/\s+/g, '').length
    }
  }
}

function characterRect(node: Text, offset: number): DOMRect {
  const range = document.createRange()
  range.setStart(node, offset)
  range.setEnd(node, offset + 1)
  return range.getBoundingClientRect()
}

/** Where the visible character at `position` is, whichever node holds it now. */
function topOfPosition(entry: Element, position: number): number | null {
  let last: TextAnchor | null = null
  for (const item of proseOf(entry)) {
    if (item.position > position) break
    last = item
  }
  if (!last) return null

  let remaining = position - last.position
  for (let offset = last.offset; offset < last.node.length; offset++) {
    if (/\s/.test(last.node.data[offset])) continue
    if (remaining-- === 0) return characterRect(last.node, offset).top
  }
  return null
}

/** The first text showing below `edge`, or the entry's last text when there is none. */
function firstTextBelow(entry: Element, edge: number): { position: number; top: number } | null {
  const range = document.createRange()
  let found: TextAnchor | null = null
  for (const item of proseOf(entry)) {
    range.selectNodeContents(item.node)
    const rect = range.getBoundingClientRect()
    // Text that draws nothing, such as a style sheet's.
    if (rect.height === 0) continue
    found = item
    if (rect.bottom > edge) break
  }
  return found && { position: found.position, top: characterRect(found.node, found.offset).top }
}

/**
 * Note which text is at the top of `scroller`, and return a function that scrolls it back there.
 *
 * The text is found again by its place in the entry rather than by its element: a picture's
 * change re-renders the whole narration, which also leaves the browser's own scroll anchoring
 * without its anchor.
 */
export function markReadingPosition(scroller: HTMLElement): () => void {
  const edge = scroller.getBoundingClientRect().top
  const entries = [...scroller.querySelectorAll<HTMLElement>('[data-entry-id]')]
  const entry =
    entries.find((candidate) => candidate.getBoundingClientRect().bottom > edge) ?? entries.at(-1)
  if (!entry) return () => {}

  const text = firstTextBelow(entry, edge)
  const entryTop = entry.getBoundingClientRect().top

  return () => {
    if (!entry.isConnected) return
    const textTop = text && topOfPosition(entry, text.position)
    const moved =
      text && textTop !== null ? textTop - text.top : entry.getBoundingClientRect().top - entryTop
    if (Math.abs(moved) >= 1) scroller.scrollTop += moved
  }
}
