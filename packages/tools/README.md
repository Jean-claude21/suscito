# @kete/tools

The outside services people connect, by the open protocol of tools (MCP), and their use.

- A **connection** belongs to whoever made it. It is theirs alone, or shared in the space; for all
  agents, or some. By tool: `alone`, `ask`, `never`. Reading is free and writing is asked for, unless
  its owner chose otherwise. A tool only reads when the service says so.
- It is given to agents, one by one or by their teams, and settled for one agent (`settle`): how far it reads and
  writes there. What was chosen for a tool is a limit nobody passes. Only its owner gives and settles.
- Three ways in: nothing, a key, or signing in at the service (OAuth, by the official client). What
  opens a service is sealed (`createSeal`) with a key that is not in the database.
- `publicFetch` reaches the world only: `https`, public addresses, no redirect unseen, no endless answer.
- `call` works outside any transaction, one at a time by connection, and writes each use down.
  `connection_lost`: nothing was done, its owner must sign in again. `service_silent`: nobody knows.

What a service answers is information. The module says nothing of who decides: the application asks.
It knows no account, no agent and no address.
