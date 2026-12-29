import { describe, it, expect } from 'vitest'
import type { EmbeddedImage } from '#lib/types/index.ts'
import { getPlacedImageIds, processStoryContent } from './ImageEmbeddingService'

/**
 * An agentic image anchored to a run of narration. `sourceText` must be at least 20
 * characters or the marker is filtered out before any of this applies.
 */
function agenticImage(sourceText: string, id = 'img-1'): EmbeddedImage {
  return {
    id,
    storyId: 'story-1',
    entryId: 'entry-1',
    sourceText,
    prompt: '',
    styleId: '',
    model: '',
    imageData: '',
    status: 'complete',
    createdAt: 0,
    generationMode: 'analyzed',
  }
}

describe('embedded image markers and dialogue', () => {
  it('renders markdown inside a marker instead of splicing it back raw', () => {
    const html = processStoryContent('The *ancient* door groaned open before them.', [
      agenticImage('The *ancient* door groaned open before them.'),
    ])

    expect(html).toContain('<em>ancient</em>')
    expect(html).not.toContain('*ancient*')
  })

  it('colours dialogue that sits entirely inside a marker', () => {
    const html = processStoryContent('He turned. "Who are you?" he asked.', [
      agenticImage('. "Who are you?" he asked'),
    ])

    expect(html).toContain('embedded-image-link')
    expect(html).toContain('<span class="dialogue-line">"Who are you?"</span>')
  })

  it('widens a marker that would cut a quote in half', () => {
    // Without the snap the marker ends mid-quote, the surviving text holds one
    // unterminated quote, and the line loses its colour with nothing to explain it.
    const html = processStoryContent('She stepped back. "Who... who are you?" The lantern swung.', [
      agenticImage('She stepped back. "Who... who are you'),
    ])

    expect(html).toContain('<span class="dialogue-line">"Who... who are you?"</span>')
    // The quote was swallowed by the link rather than left dangling outside it.
    expect(html).not.toMatch(/<\/span>\?/)
  })

  it('leaves both markers alone when widening would collide', () => {
    // Two images anchored either side of one quote. Each would have to grow across
    // the other to cover it, and an overlap corrupts both replacements — worse than
    // an uncoloured quote. So neither moves and the quote stays plain.
    const html = processStoryContent(
      'Dawn broke slowly here. "Who are you truly?" Nobody moved an inch at all.',
      [
        agenticImage('Dawn broke slowly here. "Who are you', 'img-1'),
        agenticImage('truly?" Nobody moved an inch at all.', 'img-2'),
      ],
    )

    expect(html).toContain('data-image-id="img-1"')
    expect(html).toContain('data-image-id="img-2"')
    expect(html).not.toContain('dialogue-line')
  })
})

describe('agent pictures shown in the text', () => {
  const PICTURE = '<div class="inline-generated-image"'
  const picture = (sourceText: string, over: Partial<EmbeddedImage> = {}): EmbeddedImage => ({
    ...agenticImage(sourceText),
    imageData: 'QUJD',
    ...over,
  })
  const show = (content: string, images: EmbeddedImage[]) =>
    processStoryContent(content, images, new Set(), { display: 'in-text' })

  it('puts the picture after the paragraph, never inside it', () => {
    const html = show(
      'At dawn the old mercenary stepped forward and drew steel.\n\nNobody moved.',
      [picture('the old mercenary stepped forward')],
    )

    expect(html.indexOf('drew steel.</p>')).toBeLessThan(html.indexOf(PICTURE))
    expect(html.indexOf(PICTURE)).toBeLessThan(html.indexOf('<p>Nobody moved.</p>'))
    expect(html).not.toContain('embedded-image-link')
    expect(html).not.toContain('STORYPIC')
  })

  it('shows a picture once when its phrase comes up twice', () => {
    const phrase = 'the old mercenary stepped forward'
    const html = show(`At dawn ${phrase}.\n\nAt dusk ${phrase}.`, [picture(phrase)])

    expect(html.split(PICTURE)).toHaveLength(2)
    expect(html.indexOf(PICTURE)).toBeLessThan(html.indexOf('At dusk'))
  })

  it('places a phrase too short to be a link', () => {
    const image = picture('drew her sword')
    const html = show('She drew her sword.\n\nNobody moved.', [image])

    expect(getPlacedImageIds('She drew her sword.', [image]).size).toBe(0)
    expect(html.indexOf(PICTURE)).toBeLessThan(html.indexOf('Nobody moved.'))
  })

  it('shows both pictures of one phrase, in order', () => {
    const phrase = 'the old mercenary stepped forward'
    const html = show(`At dawn ${phrase}.`, [
      picture(phrase, { id: 'img-1' }),
      picture(phrase, { id: 'img-2' }),
    ])

    expect(html.indexOf('data-image-id="img-1"')).toBeGreaterThan(-1)
    expect(html.indexOf('data-image-id="img-1"')).toBeLessThan(
      html.indexOf('data-image-id="img-2"'),
    )
  })

  it('follows the turn with a picture whose phrase is missing', () => {
    const html = show('Nobody moved.\n\nThe end.', [picture('a dragon over the burning keep')])

    expect(html.indexOf('The end.')).toBeLessThan(html.indexOf(PICTURE))
  })

  it('keeps a list whole, and finds its place in text with Windows line ends', () => {
    const html = show('Before.\r\n\r\n- one torch\r\n- two torches\r\n\r\nAfter.', [
      picture('one torch'),
    ])

    expect(html.match(/<ul>/g)).toHaveLength(1)
    expect(html.indexOf('</ul>')).toBeLessThan(html.indexOf(PICTURE))
    expect(html.indexOf(PICTURE)).toBeLessThan(html.indexOf('After.'))
  })

  it('leaves the dialogue around the phrase coloured', () => {
    const html = show('"Who goes there, stranger?" he asked.', [
      picture('Who goes there, stranger'),
    ])

    expect(html).toContain('<span class="dialogue-line">"Who goes there, stranger?"</span>')
  })

  it('reserves the space of a picture still generating', () => {
    const html = show('Nobody moved at all.', [
      picture('Nobody moved', { status: 'generating', imageData: '', width: 1024, height: 768 }),
    ])

    expect(html).toContain('aspect-ratio: 1024 / 768')
  })

  it('escapes a failure and offers the retry', () => {
    const html = show('Nobody moved at all.', [
      picture('Nobody moved', { status: 'failed', errorMessage: '<b>no $& credit</b>' }),
    ])

    expect(html).toContain('&lt;b&gt;no $&amp; credit&lt;/b&gt;')
    expect(html).toContain('data-action="regenerate"')
  })
})

describe('closed pictures', () => {
  const TAG = '<pic prompt="a lone knight on a windswept ridge"></pic>'
  const tagged = { ...agenticImage(TAG), generationMode: 'inline' as const, imageData: 'QUJD' }

  it('replaces a tag picture with the button that opens it', () => {
    const html = processStoryContent(`The wind rose.\n${TAG}`, [tagged], new Set(), {
      display: 'on-click',
    })

    expect(html).not.toContain('<img')
    expect(html).toContain('class="embedded-image-link picture-button complete"')
    expect(html).toContain('data-image-id="img-1"')
  })

  it('leaves a tag picture in the text otherwise', () => {
    for (const display of ['as-generated', 'in-text'] as const) {
      expect(processStoryContent(TAG, [tagged], new Set(), { display })).toContain('<img')
    }
  })
})
