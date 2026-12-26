# @kete/work

Who does what, on which matter. An **attribution** is a lasting responsibility: what wakes it, what it
must return, who holds it. A **case** gathers the facts of one matter from start to end.

- `publish` a fact; whoever waits for it is woken, once per version.
- A machine `claim`s a run, reads `current`, then `deliver`s, `act`s or asks a `question`.
- `act` is the gate to the outside: alone, with a person's word, or never. The agent has no say in it.
- When a fact changes, what rested on it is dropped (`stale`) or waits (`held`).
- A **team** gathers agents and people for one purpose; its agents receive its purpose and its skills.
- `tidy` says when to come back. Nothing polls.

`work.ts` puts the parts together, each knowing only those before it: `holders` (who answers for what),
`requests` (what is asked of people), `matters` (cases and facts), `words` (what is said), `passes` (a run
seen from a machine), `answers` (what people decide), `reading`.

The rules are in `docs/RULES.md`. The module knows no person, only their ids, and performs no action
itself: the application does, after `begin`, and tells how it `ended`.
