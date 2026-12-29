---
summary:
  "Place story pictures by the Story Pictures setting alone; never read the story's image mode to
  decide how a picture is shown."
---

# Show story pictures by a reading setting, not by how they were made

## Context and Problem Statement

An image mode used to decide two things: who asks for a picture, and where it appears. Agent mode
hid its pictures behind a linked phrase, and Inline mode put them in the text, so a reader who
wanted the agent's choices in the text had no way to get them. Where should the display be decided?

## Considered Options

- An app-wide display setting, separate from the mode
- A display setting on each story
- The image mode decides, as before

## Decision Outcome

Chosen option: "An app-wide display setting, separate from the mode", because it is a reading
preference like dialogue highlighting. It applies to every picture already in a story, including one
whose mode has changed since or is now Text Only.

"As generated" is the default and keeps the earlier display.

### Consequences

- Good, because nothing is stored on a picture or a story, so changing the setting is always
  reversible.
- Good, because a new way of making pictures needs no display of its own.
- Bad, because two stories can't be shown differently.
- Bad, because in Visual Prose an agent picture shown in the text follows the whole turn: the
  model's own HTML has no paragraph it can safely follow.
- Bad, because an unplaced picture can't be dragged to a paragraph while pictures are in the text.
