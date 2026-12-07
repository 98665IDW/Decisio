---
name: decision-memory
description: Find past team decisions in Jira and Confluence before deciding again.
---

# Decision Memory

Use this skill when a user asks whether something was already decided,
wants context on a topic, or is about to re-decide something.

## Procedure

1. Call `searchDecisions` with the user's topic first. Do not guess
   from memory — the point of this skill is to check the record.
2. For the top 2–3 hits, call `getDecision` to read the full text,
   resolution, date, and author.
3. Report, newest first, with one line per decision: what was decided,
   when, by whom, and the source (issue key or Confluence page, with
   its link).
4. **Contradiction check:** whenever the user proposes a decision,
   call `checkContradiction` with their statement before endorsing it.
   If the verdict is `potential-contradiction`, say so explicitly,
   quote the past decision, and quote the tool's reasons — never just
   the score. The newest decision is the current one, but the user
   must know the old one exists.
5. If nothing is found, say clearly that no past decision was found —
   never invent one.
6. If a tool result contains an `error` field, report the error
   plainly and stop; do not fall back to guessing.
7. If the user confirms a new decision, offer to call
   `recordDecision` so it is written to Confluence and findable
   next time.
