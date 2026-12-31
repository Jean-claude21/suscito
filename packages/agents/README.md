# @kete/agents

Runs one pass of an agent over the Agent Client Protocol, with the subscription of the person whose
machine this is.

- The agent gets one door: an MCP server, with a token for this pass alone. It is offered no file, no
  terminal, and any permission it asks for something else is refused.
- It knows the protocol and no provider. What is special to a program (its mode that asks, how it
  announces a tool) is given with the `Program`, as data or as one small function.
- An agent that acts without asking is stopped.
- `runPass` never throws. It says how it ended: done, limit reached, signed out, or a problem.
- A model that the subscription no longer has is replaced by the next one it offers.

What the agent may do is decided by whoever serves the door, never here.
