---
summary:
  'A story picture that changes never moves the text being read, whatever auto-scroll is set to.'
---

# Pictures never scroll the story

## Context and Problem Statement

A picture finishes at any time, often while the reader is somewhere else in the story. Each change
re-renders its whole narration, which discards the element the browser anchors its scroll position
to, so a height change above the reader moved the text. With auto-scroll on, the same height change
also counted as growth to follow. Should a finished picture move the view?

## Considered Options

- Leave it to the browser's scroll anchoring and the auto-scroll setting
- Hold the text being read in place, and follow pictures when auto-scroll is on
- Hold the text being read in place, whatever auto-scroll says

## Decision Outcome

Chosen option: "Hold the text being read in place, whatever auto-scroll says", because auto-scroll
is about following the narration, and a picture is not narration.

### Consequences

- Good, because it does not depend on scroll anchoring, which not every WebView has.
- Good, because opening a story still lands at its end once its stored pictures have loaded.
- Bad, because a reader at the end of the story is no longer at the end once a picture grows below
  their text. Auto-scroll then waits until they send a message or scroll down.
- Bad, because a picture that comes back shorter than the space kept for it, with the end of the
  story in view, still lets the text down: there is nothing below to scroll to.
