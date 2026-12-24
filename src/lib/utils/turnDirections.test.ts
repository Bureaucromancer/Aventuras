import { describe, expect, it } from 'vitest'
import type { StoryEntry, TurnDirection } from '#lib/types/index.ts'
import {
  activeDirections,
  directionLabel,
  parseDirections,
  retrievalQueryFor,
  serializeDirections,
  withDirections,
} from './turnDirections'

function ids() {
  let n = 0
  return () => `d${++n}`
}

const parse = (raw: string, defaultOocTurns: number | null = 1) =>
  parseDirections(raw, { defaultOocTurns, makeId: ids() })

const strip = (ds: TurnDirection[]) => ds.map(({ kind, text, turns }) => ({ kind, text, turns }))

describe('parseDirections', () => {
  it('takes OOC lines out of the action', () => {
    const r = parse('OOC: the guard takes the bribe\nI hand over the coins.')
    expect(r.action).toBe('I hand over the coins.')
    expect(strip(r.directions)).toEqual([
      { kind: 'ooc', text: 'the guard takes the bribe', turns: 1 },
    ])
    expect(r.problems).toEqual([])
  })

  it('reads counts, empty brackets and * in any case', () => {
    const r = parse('ooc[3]: rain\nOoc[]: wind\nOOC[*]: keep it grim', 1)
    expect(strip(r.directions).map((d) => d.turns)).toEqual([3, 1, null])
  })

  it('applies the default lifetime to OOC: and OOC[]: only', () => {
    const r = parse('OOC: a\nOOC[]: b\nOOC[2]: c\nLEN: short', null)
    expect(strip(r.directions).map((d) => d.turns)).toEqual([null, null, 2, 1])
  })

  it('reads LEN values and aliases', () => {
    const r = parse('LEN: adaptive\nLEN[2]: S\nI wait.')
    expect(strip(r.directions)).toEqual([
      { kind: 'length', text: 'dynamic', turns: 1 },
      { kind: 'length', text: 'short', turns: 2 },
    ])
    expect(r.action).toBe('I wait.')
  })

  it('leaves an unknown LEN value in the action with a problem', () => {
    const r = parse('LEN: Hello there, friend.')
    expect(r.directions).toEqual([])
    expect(r.action).toBe('LEN: Hello there, friend.')
    expect(r.problems).toHaveLength(1)
  })

  it('matches LEN only in capitals, so a character named Len can speak', () => {
    const r = parse('Len: Hello there, friend.\nlen[2]: short\n(Len: aside)')
    expect(r.directions).toEqual([])
    expect(r.problems).toEqual([])
    expect(r.action).toBe('Len: Hello there, friend.\nlen[2]: short\n(Len: aside)')
  })

  it('only matches at the start of a line', () => {
    const r = parse('I say, "OOC: nothing" and leave.')
    expect(r.directions).toEqual([])
    expect(r.action).toBe('I say, "OOC: nothing" and leave.')
  })

  it('keeps OOC[0], empty bodies and malformed brackets as text, with problems', () => {
    const r = parse('OOC[0]: x\nOOC:   \nOOC[two]: y')
    expect(r.directions).toEqual([])
    expect(r.action).toBe('OOC[0]: x\nOOC:   \nOOC[two]: y')
    expect(r.problems.map((p) => p.line)).toEqual([1, 2, 3])
  })

  it('sends an escaped tag as text without the backslash', () => {
    const r = parse('\\OOC: literal\n  \\(OOC: also literal)')
    expect(r.directions).toEqual([])
    expect(r.action).toBe('OOC: literal\n  (OOC: also literal)')
  })

  it('allows several directions in one input', () => {
    const r = parse('OOC: one\nI act.\nOOC[*]: two\nLEN: long')
    expect(r.directions.map((d) => d.text)).toEqual(['one', 'two', 'long'])
    expect(r.action).toBe('I act.')
  })

  it('makes a direction-only turn when nothing else is typed', () => {
    const r = parse('OOC: the storm breaks')
    expect(r.action).toBe('')
    expect(r.directions).toHaveLength(1)
  })

  describe('parenthesised form', () => {
    it('spans lines up to the balancing bracket', () => {
      const r = parse(
        '(OOC[*]: Heist rules:\n- nobody dies\n- the vault is empty)\nI pick the lock.',
      )
      expect(strip(r.directions)).toEqual([
        { kind: 'ooc', text: 'Heist rules:\n- nobody dies\n- the vault is empty', turns: null },
      ])
      expect(r.action).toBe('I pick the lock.')
    })

    it('counts brackets inside, so a nested tag is text of the outer one', () => {
      const r = parse('(OOC: she says (quietly) no\n(OOC: inner) stays\nOOC: also inner)')
      expect(r.directions).toHaveLength(1)
      expect(r.directions[0].text).toBe(
        'she says (quietly) no\n(OOC: inner) stays\nOOC: also inner',
      )
      expect(r.action).toBe('')
    })

    it('returns text after the closing bracket to the action', () => {
      const r = parse('(OOC: make it rain) I open the umbrella.')
      expect(r.directions[0].text).toBe('make it rain')
      expect(r.action).toBe('I open the umbrella.')
    })

    it('takes nothing when the bracket never closes', () => {
      const raw = '(OOC: forgot to close\nI run.'
      const r = parse(raw)
      expect(r.directions).toEqual([])
      expect(r.action).toBe(raw)
      expect(r.problems).toHaveLength(1)
    })

    it('refuses a LEN that spans lines', () => {
      const r = parse('(LEN: short\n)')
      expect(r.directions).toEqual([])
      expect(r.action).toBe('(LEN: short\n)')
    })
  })
})

describe('serializeDirections', () => {
  it('parses back to the same directions', () => {
    const raw = 'OOC[3]: a\n(OOC[*]: multi\nline)\nLEN[1]: short\nI act.'
    const first = parse(raw)
    const again = parse(withDirections(first.action, first.directions))
    expect(strip(again.directions)).toEqual(strip(first.directions))
    expect(again.action).toBe(first.action)
  })

  it('writes explicit counts', () => {
    expect(
      serializeDirections([
        { id: 'a', kind: 'ooc', text: 'x', turns: 1 },
        { id: 'b', kind: 'length', text: 'long', turns: null },
      ]),
    ).toBe('OOC[1]: x\nLEN[*]: long')
  })
})

function action(id: string, position: number, directions?: TurnDirection[]): StoryEntry {
  return {
    id,
    storyId: 's',
    type: 'user_action',
    content: id,
    parentId: null,
    position,
    createdAt: 0,
    metadata: directions ? { directions } : null,
    branchId: null,
  }
}

function narration(id: string, position: number): StoryEntry {
  return { ...action(id, position), type: 'narration' }
}

const d = (id: string, turns: number | null, kind: 'ooc' | 'length' = 'ooc', text = id) => ({
  id,
  kind,
  text,
  turns,
})

describe('activeDirections', () => {
  const entries = [
    action('a1', 0, [d('once', 1), d('three', 3), d('forever', null)]),
    narration('n1', 1),
    action('a2', 2, [d('len-short', 2, 'length', 'short')]),
    narration('n2', 3),
    action('a3', 4, [d('now', 1)]),
    narration('n3', 5),
    action('a4', 6),
  ]

  it('splits the current action from earlier ones still running', () => {
    const r = activeDirections(entries, 'a1')
    expect(r.fresh.map((x) => x.id)).toEqual(['once', 'three', 'forever'])
    expect(r.standing).toEqual([])
  })

  it('counts turns as actions on the path', () => {
    const r = activeDirections(entries, 'a3')
    expect(r.fresh.map((x) => x.id)).toEqual(['now'])
    expect(r.standing.map((x) => [x.id, x.turnsLeft, x.sourceEntry])).toEqual([
      ['three', 1, 1],
      ['forever', null, 1],
      ['len-short', 1, 3],
    ])
    expect(r.length).toBe('short')
  })

  it('drops what has run out', () => {
    const r = activeDirections(entries, 'a4')
    expect(r.standing.map((x) => x.id)).toEqual(['forever'])
    expect(r.length).toBeNull()
  })

  it('lets the newest length win', () => {
    const r = activeDirections(
      [
        action('x', 0, [d('l1', null, 'length', 'long')]),
        action('y', 1, [d('l2', 1, 'length', 'short')]),
      ],
      'y',
    )
    expect(r.length).toBe('short')
    expect(
      activeDirections(
        [
          action('x', 0, [d('l1', null, 'length', 'long')]),
          action('y', 1, [d('l2', 1, 'length', 'short')]),
          action('z', 2),
        ],
        'z',
      ).length,
    ).toBe('long')
  })

  it('returns nothing for an id not on the path', () => {
    expect(activeDirections(entries, 'gone').fresh).toEqual([])
  })
})

describe('retrievalQueryFor', () => {
  it('adds this turn\u2019s OOC text and skips lengths', () => {
    const e = action('', 0, [d('The Ashen Knight arrives', 1), d('l', 1, 'length', 'short')])
    expect(retrievalQueryFor(e)).toBe('The Ashen Knight arrives')
  })
})

describe('directionLabel', () => {
  it('names the lifetime', () => {
    expect(directionLabel(d('x', 3))).toBe('OOC · 3 turns')
    expect(directionLabel(d('x', null, 'length', 'dynamic'))).toBe(
      'Length · adaptive · until ended',
    )
  })
})
