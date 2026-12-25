# Plan : 001-base

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

**Spec** : [spec.md](spec.md) | Node 22, TypeScript, Postgres 17, Vitest.

## Approche

Module `packages/base`, sur `packages/core` (transactions par espace, migrations). Une seule écriture : un changement fait d'opérations. Règles d'accès par ligne dans la migration.

## Constitution

Vérifiée après coup, sans écart connu, sauf la méthode : plan et tâches n'ont pas précédé le code.
