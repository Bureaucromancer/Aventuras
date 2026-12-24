---
summary:
  'Keep OOC: and LEN: lines out of the action text: store them on the action entry, work out which
  apply from the current path, and give them to the narrator and retrieval only.'
tags: [persistence]
scope: [src/lib/services/generation, src/lib/services/ai/generation, src/lib/utils]
---

# Turn directions live on actions and are read from the path

## Context and Problem Statement

Players steer the narrator with inline out-of-character notes such as
`(OOC: the guard takes the bribe)`. Typed into the action, the note gets the Do/Say prefix
(`I (OOC: …)`), stays in the entry forever, is replayed as an `[ACTION]` on every later turn, and
reaches retrieval, classification, suggestions and exports as if the character had done it. Players
also want a note to last several turns, or until they end it, and to shorten or lengthen a reply for
a turn or two without changing the story's length setting. Where should such a note live, and who
should read it?

## Considered Options

- Directions parsed out of the action at submit and stored on the action entry, with the set in
  force worked out from the current path
- A second input box per turn, stored the same way
- Directions kept in the action text, with the narrator told to treat `OOC:` lines specially
- A story-level list of active directions, edited from a panel
- The status quo: notes typed into the action as plain text

## Decision Outcome

Chosen option: "Directions parsed out of the action at submit and stored on the action entry",
because the entry already carries everything a direction must follow: branches inherit it, and
regenerate, retry, rollback and deletion remove it with the turn.

- **Syntax** (`utils/turnDirections.ts`). A line starting with `OOC:` or `LEN:` is a direction, with
  an optional lifetime in brackets: `OOC[3]:` lasts three turns, `OOC[*]:` until ended, `OOC:` and
  `OOC[]:` the default (one turn unless the Interface setting makes it until ended). `LEN` takes
  `short`, `medium`, `long` or `adaptive` and defaults to one turn whatever that setting says. A
  line starting `(OOC:` runs to the bracket that balances it, across lines, and every tag inside it
  is text. Only line starts count, so nothing inside dialogue is caught; `\OOC:` sends the line as
  text. `OOC` matches in any case, `LEN` only in capitals, so `Len: hi` stays a line of dialogue. A
  line that looks like a direction but isn't one (`OOC[0]`, an empty body, an unknown length, an
  unclosed bracket) stays in the action and is shown as a problem before sending. Parsing runs on
  the raw input, before the action prefix, at submit, on an entry edit and on retry, never on
  imported text.
- **Storage.** `metadata.directions` on the `user_action` entry, with the lifetime resolved at parse
  time, so changing the default later changes no old direction. The action's `content` holds only
  the action; an input that is all directions saves an empty `content` and is still a turn.
- **What applies.** A turn is a `user_action` on the current path. A direction with `turns = n` set
  on action _i_ applies to actions _i_ to _i + n − 1_. `activeDirections` folds over the whole
  branch view, chapterized entries included, so nothing outside the entries holds this state.
- **Who reads them.** The narrator gets the `OOC` directions as the `turn-direction` template's
  block after the current action, split into those set this turn and those still in force, and the
  newest `LEN` in force replaces `targetResponseLength`. Retrieval searches with the action plus
  this turn's `OOC` text, and the retrieval cache is keyed on that. Classification, suggestions,
  action choices, chapters, lore management, the style review and images never see them: they record
  what happened, not what was asked for. An action sent with only directions has empty text, and
  every builder that quotes history as action lines skips it (`isWordlessAction`).

### Consequences

- Good, because the action text stays clean everywhere it is read, and history never replays a
  direction as something the character did.
- Good, because branches, rollback, regenerate and retry need no direction-specific code.
- Bad, because a `LEN` override changes the system prompt for the turns it covers, so a provider's
  automatic prefix cache misses on those turns.
- Bad, because a fact stated only in a one-turn direction is gone after that turn; `OOC[*]` or a
  lorebook entry keeps it.

## More Information

Ending or changing a running direction before its count runs out, and a panel listing the ones in
force, are not built yet. They will write onto the newest action, read by the same fold.
