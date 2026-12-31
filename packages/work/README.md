# @kete/work

Who does what, on which matter. An **attribution** is a lasting responsibility: what wakes it, what it
must return, who holds it. A **case** gathers the facts of one matter from start to end.

- `publish` a fact; whoever waits for it is woken, once per version.
- A machine `claim`s a run, reads `current`, then `deliver`s, `act`s or asks a `question`.
- `act` is the gate to the outside: alone, with a person's word, or never. The agent has no say in it.
- When a fact changes, what rested on it is dropped (`stale`) or waits (`held`).
- A **team** gathers agents and people for one purpose; its agents receive its purpose and its skills.
- A **skill** is kept once and given to agents, teams or everyone. An agent is told its name and when it is of use, and
  opens it (`open_skill`) when it needs it; its documents belong to the application.
- A **correction** is a value an agent wrote and a person changed. The agent is called once, a little later, to propose a
  small change of the skill it had followed; a person tries it on past works (`tryChange`) and decides. Each change is a
  **version**, and `reliability` says how many works were looked at, and corrected.
- A **project** has an objective, an end and steps; it gathers members of several teams and opens nothing to them.
  An agent reads the projects it is in and ticks its own steps only.
- `recordsMoved` (told by the base) and `ring` (when an hour comes) open a case and start one attribution.
- An attribution nobody holds (`does`) is a **step**: the engine makes or changes a record itself, once for one record,
  and tells the person who answers for it when it cannot. `wake.when` waits for what a result says, `wake.after` for a
  moment; both are looked at again when the moment comes. `around` tells what goes on about a record.
- `later`: an agent comes back by itself at a moment it chose; something new takes its place.
- `tidy` says when to come back. Nothing polls.

`work.ts` puts the parts together, each knowing only those before it: `holders` (who answers for what),
`requests` (what is asked of people), `matters` (cases and facts), `doing` and `steps` (what is done by itself),
`starts` (a record or an hour that starts the work), `clock` (when an hour comes, somewhere), `words` (what is said), `passes` (a run
seen from a machine), `answers` (what people decide), `reading`.

Each pass leaves a line, however it ended. `review` reads them over a period: how many, how long, what
failed, what people decided, and what was consumed when the program said it.

What an agent keeps in mind (`lessons`) is made of short sentences: it proposes one, a person accepts it, for
one agent or for all. What a person corrected is shown once, the next time the agent does the same.

`path.ts` tells how steps follow one another, with no server behind: the drawing reads it too.

The rules are in `docs/RULES.md`. The module knows no person, only their ids, and performs no action
itself: the application does, after `begin`, and tells how it `ended`.

A **briefing** is what a person asks an agent to bring them at an hour they chose: `whatChanged` tells the
agent what moved since the last time, never what is private; it says what matters, or nothing. Between two, if they ask for it, `watchFor` plans one look
at the next hour when something moved, and the agent speaks only of a problem that cannot wait.

A **call** (`startCall`, `heard`, `endCall`) is a pass held by a person's line instead of a machine:
same conversation, same tools, same rights. It is never begun again by itself, and what was said is kept
as it is said. How the voice is heard and made belongs to the application.
