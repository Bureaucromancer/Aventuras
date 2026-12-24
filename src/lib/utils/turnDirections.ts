import type { StoryEntry, TargetLength, TurnDirection } from '#lib/types/index.ts'

/**
 * Inline turn directions: `OOC:` lines that steer the narrator and `LEN:` lines that override
 * the story's reply length, typed into the action input and taken out of the action before it
 * is prefixed or saved. See [turn-directions-live-on-actions](../../../docs/decisions/2026-12-24-turn-directions-live-on-actions.md).
 */

export type DirectionKind = TurnDirection['kind']

export interface DirectionProblem {
  /** 1-based line of the input the problem starts on. */
  line: number
  message: string
}

export interface ParsedInput {
  /** The input with every direction line removed: what is prefixed and saved as the action. */
  action: string
  directions: TurnDirection[]
  /** Lines that look like a direction but are not one; they stay in `action`. */
  problems: DirectionProblem[]
}

export interface ParseOptions {
  /** Lifetime of `OOC:` and `OOC[]:`; `null` means until ended. `LEN` always defaults to one turn. */
  defaultOocTurns: number | null
  makeId?: () => string
}

const TAGS: Record<string, DirectionKind> = { OOC: 'ooc', LEN: 'length' }

const LENGTH_VALUES: Record<string, TargetLength> = {
  short: 'short',
  s: 'short',
  medium: 'medium',
  med: 'medium',
  m: 'medium',
  long: 'long',
  l: 'long',
  dynamic: 'dynamic',
  adaptive: 'dynamic',
  auto: 'dynamic',
}

const COUNT = String.raw`(?:\[\s*(\d{1,3}|\*)?\s*\])?`
/**
 * `OOC` in any case, `LEN` in capitals only: `Len: hello` is a character named Len speaking,
 * not a malformed length tag. Spelled out rather than an `i` flag so LEN stays exact.
 */
const TAG = String.raw`([Oo][Oo][Cc]|LEN)`
const TAG_NC = String.raw`(?:[Oo][Oo][Cc]|LEN)`

const BARE = new RegExp(String.raw`^\s*${TAG}\s*${COUNT}\s*:(.*)$`)
const OPEN = new RegExp(String.raw`^(\s*)\(\s*${TAG}\s*${COUNT}\s*:`)
const ESCAPED = new RegExp(String.raw`^(\s*)\\(?=\(?\s*${TAG_NC}\b)`)
/** A tag with something other than a count in its brackets, which the two patterns above skip. */
const MALFORMED = new RegExp(String.raw`^\s*\(?\s*${TAG_NC}\s*\[[^\]]*\]\s*:`)

export function lengthValue(text: string): TargetLength | null {
  return LENGTH_VALUES[text.trim().toLowerCase()] ?? null
}

function turnsFrom(count: string | undefined, kind: DirectionKind, options: ParseOptions) {
  if (count === '*') return null
  if (count === undefined || count === '') return kind === 'length' ? 1 : options.defaultOocTurns
  return Number(count)
}

/**
 * Index just past the `)` that balances the `(` at `start`, or -1 when the text ends first.
 * Every bracket inside counts, so a nested `(OOC: …)` is text of the direction it sits in.
 */
function closingParen(text: string, start: number): number {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    if (text[i] === '(') depth++
    else if (text[i] === ')' && --depth === 0) return i + 1
  }
  return -1
}

export function parseDirections(raw: string, options: ParseOptions): ParsedInput {
  const makeId = options.makeId ?? (() => crypto.randomUUID())
  const lines = raw.split('\n')
  const action: string[] = []
  const directions: TurnDirection[] = []
  const problems: DirectionProblem[] = []

  const accept = (tag: string, count: string | undefined, body: string, line: number) => {
    const kind = TAGS[tag.toUpperCase()]
    const text = body.trim()
    if (count === '0') {
      problems.push({ line, message: `${tag}[0] lasts no turns, so it was left in the action.` })
      return false
    }
    if (!text) {
      problems.push({ line, message: `${tag} has nothing after the colon.` })
      return false
    }
    if (kind === 'length') {
      const value = lengthValue(text)
      if (!value) {
        problems.push({
          line,
          message: `LEN takes short, medium, long or adaptive, not "${text}".`,
        })
        return false
      }
      directions.push({ id: makeId(), kind, text: value, turns: turnsFrom(count, kind, options) })
      return true
    }
    directions.push({ id: makeId(), kind, text, turns: turnsFrom(count, kind, options) })
    return true
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const escaped = ESCAPED.exec(line)
    if (escaped) {
      action.push(escaped[1] + line.slice(escaped[0].length))
      continue
    }

    const open = OPEN.exec(line)
    if (open) {
      const rest = lines.slice(i).join('\n')
      const start = open[1].length
      const end = closingParen(rest, start)
      if (end < 0) {
        problems.push({ line: i + 1, message: `This (${open[2]}: has no closing ")".` })
        action.push(line)
        continue
      }
      const body = rest.slice(open[0].length, end - 1)
      const spanned = rest.slice(0, end).split('\n').length
      const after = rest.slice(end).split('\n')[0]
      const bodyOk = !(TAGS[open[2].toUpperCase()] === 'length' && body.includes('\n'))
      if (bodyOk && accept(open[2], open[3], body, i + 1)) {
        if (after.trim()) action.push(after.trim())
      } else {
        if (!bodyOk) problems.push({ line: i + 1, message: 'LEN takes one word on one line.' })
        action.push(...lines.slice(i, i + spanned))
      }
      i += spanned - 1
      continue
    }

    const bare = BARE.exec(line)
    if (bare) {
      if (!accept(bare[1], bare[2], bare[3], i + 1)) action.push(line)
      continue
    }

    if (MALFORMED.test(line)) {
      problems.push({
        line: i + 1,
        message: 'Brackets take a number of turns, or * for until ended.',
      })
    }
    action.push(line)
  }

  return { action: action.join('\n').trim(), directions, problems }
}

function header(direction: TurnDirection): string {
  const tag = direction.kind === 'length' ? 'LEN' : 'OOC'
  return `${tag}[${direction.turns === null ? '*' : direction.turns}]`
}

/** The lines that parse back to `directions`, explicit counts and all. */
export function serializeDirections(directions: readonly TurnDirection[]): string {
  return directions
    .map((d) => (d.text.includes('\n') ? `(${header(d)}: ${d.text})` : `${header(d)}: ${d.text}`))
    .join('\n')
}

/** An action's text with its directions written back above it, for editing. */
export function withDirections(content: string, directions: readonly TurnDirection[] | undefined) {
  const lines = serializeDirections(directions ?? [])
  if (!lines) return content
  return content ? `${lines}\n${content}` : lines
}

export interface ActiveDirection extends TurnDirection {
  /** Entry number (position + 1) of the action that set it. */
  sourceEntry: number
  /** Turns left including the current one; `null` until ended. */
  turnsLeft: number | null
}

export interface ActiveDirections {
  /** Set on the current action. */
  fresh: ActiveDirection[]
  /** Set on an earlier action and still running. */
  standing: ActiveDirection[]
  /** The newest active `LEN`, which overrides the story's reply length. */
  length: TargetLength | null
}

export const NO_DIRECTIONS: ActiveDirections = { fresh: [], standing: [], length: null }

/**
 * Which directions apply to the action `currentId`, read from the path: a turn is a
 * `user_action`, and a direction with `turns = n` set on action i applies to actions
 * i … i + n − 1. Pass the whole branch view, not the visible entries, so a standing direction
 * survives its action being folded into a chapter.
 */
export function activeDirections(
  entries: readonly StoryEntry[],
  currentId: string,
): ActiveDirections {
  const actions = entries.filter((e) => e.type === 'user_action')
  const current = actions.findIndex((e) => e.id === currentId)
  if (current < 0) return NO_DIRECTIONS

  const fresh: ActiveDirection[] = []
  const standing: ActiveDirection[] = []
  for (let i = 0; i <= current; i++) {
    const entry = actions[i]
    for (const d of entry.metadata?.directions ?? []) {
      const age = current - i
      if (d.turns !== null && age >= d.turns) continue
      const active = {
        ...d,
        sourceEntry: entry.position + 1,
        turnsLeft: d.turns === null ? null : d.turns - age,
      }
      ;(i === current ? fresh : standing).push(active)
    }
  }

  const lengths = [...standing, ...fresh].filter((d) => d.kind === 'length')
  const newest = lengths.at(-1)
  return { fresh, standing, length: newest ? lengthValue(newest.text) : null }
}

/** What retrieval searches with: the action, plus the directions it sets this turn. */
export function retrievalQueryFor(entry: Pick<StoryEntry, 'content' | 'metadata'>): string {
  const fresh = (entry.metadata?.directions ?? [])
    .filter((d) => d.kind === 'ooc')
    .map((d) => d.text)
  return [entry.content, ...fresh].filter((s) => s.trim()).join('\n')
}

export function describeLifetime(turns: number | null): string {
  if (turns === null) return 'until ended'
  return turns === 1 ? '1 turn' : `${turns} turns`
}

/** A compact label for a chip: `OOC · 3 turns` or `Length · short · 1 turn`. */
export function directionLabel(d: Pick<TurnDirection, 'kind' | 'text' | 'turns'>): string {
  return d.kind === 'length'
    ? `Length · ${d.text === 'dynamic' ? 'adaptive' : d.text} · ${describeLifetime(d.turns)}`
    : `OOC · ${describeLifetime(d.turns)}`
}
