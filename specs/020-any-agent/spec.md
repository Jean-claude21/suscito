# 020 — N'importe quel agent

**Branche** : `020-any-agent` | **Créée** : 2026-12-25 | **État** : fini

Demande de l'auteur : la connexion doit être générique (ACP), et marcher avec son abonnement Google
Antigravity comme avec Codex. Avancée avant 006, car elle sert à essayer tout le système.

## Constat

Le module `@kete/agents` parle bien ACP, mais trois choses restaient propres à Codex : le programme lancé
par la machine, le filtre des outils (il lisait un titre `work: outil`), et les écrans.

## Récits

### Récit 1 — Mon abonnement Google (P1)

1. **Étant donné** une machine où Antigravity est connecté, **quand** un message arrive, **alors** les agents
   travaillent avec lui, sans rien changer d'autre.
2. **Étant donné** l'écran Connexions, **quand** je choisis Antigravity, **alors** je lis ses étapes à lui, et
   ensuite quel programme est relié.

### Récit 2 — Plusieurs abonnements (P1)

1. **Étant donné** deux programmes sur la machine, **quand** le premier atteint sa limite ou se déconnecte,
   **alors** le suivant prend le travail.

### Récit 3 — Un autre programme ACP (P2)

1. **Étant donné** un programme ACP que Suscito ne connaît pas, **quand** je donne sa commande, **alors** il
   est lancé et tenu par les mêmes règles.

## Exigences

- **FR-001** : Aucun nom de fournisseur dans `packages/` ; la CI le vérifie.
- **FR-002** : Seuls les outils de la porte passent, reconnus par ce que le protocole déclare. Un titre ne
  suffit jamais pour une commande, une écriture ou un accès au web.
- **FR-003** : Un programme réglé pour tout accepter est remis dans son mode qui demande. Sinon, il ne
  travaille pas.
- **FR-004** : Un agent qui agit hors de la porte sans demander est arrêté.
- **FR-005** : Le programme du fournisseur est lancé tel quel ; sa connexion n'est ni lue ni copiée.
- **FR-006** : Un travail déjà commencé ne passe pas à un autre programme : rien n'est fait deux fois.

## Critères et résultats

| N°  | Critère                                                                                      | État                                               |
| --- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 1   | Antigravity fait la boucle entière de 004, avec un vrai abonnement                           | réussi, 2 boucles sur 2, 8 points sur 8            |
| 2   | Codex fait toujours la même boucle                                                           | réussi, 2 boucles sur 2 après correction du filtre |
| 3   | Fichier, commande, écriture, web, sous-agent : refusés, avec le vrai Antigravity             | réussi, sauf la recherche Google (voir plus bas)   |
| 4   | Une commande qui porte le nom d'un outil de la porte est refusée                             | réussi                                             |
| 5   | Un programme en mode « tout accepter » est remis en mode qui demande                         | réussi                                             |
| 6   | Un agent qui agit sans demander est arrêté                                                   | réussi                                             |
| 7   | Premier abonnement à sa limite : le second fait le travail ; aucun reste : le travail attend | réussi, avec des programmes d'essai                |
| 8   | L'écran donne les étapes de chaque programme et dit lequel est relié, en français et anglais | réussi                                             |
| 9   | Un nom de fournisseur dans `packages/` fait échouer la CI                                    | réussi                                             |

### Ce que les essais ont montré (2026-12-25)

Antigravity CLI 1.6.2 et Codex CLI 0.173.0, avec de vrais abonnements, sur un poste Windows.
`apps/server/trial/real.ts` joue la boucle entière ; `apps/machine/trial/door.ts` pousse le programme à
sortir de la porte.

- Antigravity 1.6.2 **lit n'importe quel fichier du poste sans demander**. Suscito lui donne donc un dossier
  de réglages à part, en mode strict. Ceux de la personne ne changent pas.
- Il annonce ses outils autrement que Codex, et de deux façons. La première écriture du filtre, plus
  stricte, bloquait Codex : la boucle réelle l'a montré, les essais automatiques non. Ils le voient désormais.
- La porte s'appelait `work`, un nom que la personne pouvait déjà donner à un serveur à elle. C'est
  maintenant `kete_door`.
- **Limite connue** : Antigravity fait une recherche Google sans demander. Ses mots partent chez Google, qui
  reçoit déjà le travail. L'écran Connexions le dit.
- La boucle a pris de 178 à 184 secondes avec Antigravity, 111 et 161 avec Codex. C'est trop peu pour comparer.

### Pas essayé

Une vraie limite d'abonnement atteinte ; macOS et Linux ; une version d'Antigravity avant 1.6 ; un
programme autre que ces deux-là.

## Hors de cette spec

- Le lieu où tourne la machine : ordinateur, serveur de la personne, sandbox fournie. C'est 007.
- Choisir un abonnement pour chaque agent, et plusieurs machines par personne : 007 aussi.
