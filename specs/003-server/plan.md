# Plan : 003-server

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

**Spec** : [spec.md](spec.md) | Node 22, TypeScript, Postgres 17, Vitest.

## Approche

`apps/server` (Hono), `apps/machine`, `packages/agents` (ACP). Le serveur parle aux pages et aux machines par une ligne ouverte ; l'agent agit par une porte MCP propre à un travail.

## Constitution

Vérifiée après coup, sans écart connu, sauf la méthode : plan et tâches n'ont pas précédé le code.
