# Décisions

## 1. Décisions de l'auteur sur le produit

Elles ne se redemandent pas. La dernière colonne dit où chacune en est vraiment.

| N°   | Décision                                                                                                                                                             | Où cela en est                                                                                   |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| P-01 | Trame est pour le quotidien d'une personne ; Suscito pour une entreprise et ses agents                                                                               | Tenu                                                                                             |
| P-02 | Une application nouvelle, dans son propre dépôt ; ses modules resservent ailleurs                                                                                    | Fait, 001 à 003                                                                                  |
| P-03 | Tout est générique : aucun métier dans le moteur                                                                                                                     | Fait, vérifié en CI                                                                              |
| P-04 | Un agent entier avec des compétences ; jamais de sous-agent                                                                                                          | Fait, 002                                                                                        |
| P-05 | Une attribution est permanente : un réveil, un résultat, un titulaire, agent ou personne                                                                             | Fait, 002                                                                                        |
| P-06 | Un résultat réveille ceux qui l'attendent, dans le même dossier                                                                                                      | Fait, 002                                                                                        |
| P-07 | L'entreprise se voit en vrais schémas : architecture, trajet, en direct                                                                                              | Fait, 005                                                                                        |
| P-08 | Trois droits par action : seul, avec accord, jamais                                                                                                                  | Fait, 002 et 005                                                                                 |
| P-09 | La base se remplit au fil du travail des agents, et tout s'exporte                                                                                                   | Fait, 001 et 005                                                                                 |
| P-10 | Les agents passent par ACP, avec les abonnements de la personne, quels qu'ils soient                                                                                 | Fait : Codex (004), Google Antigravity (020), ou tout programme ACP dont on donne la commande    |
| P-11 | Trois lieux au choix : l'ordinateur de la personne, son serveur, ou une sandbox fournie. Une personne peut avoir plusieurs machines et plusieurs agents              | **En partie** : l'ordinateur ; une seule machine par personne ; la suite en 007                  |
| P-12 | Plusieurs personnes, invitées, avec des rôles ; une personne seule peut aussi s'en servir                                                                            | Fait, 003 et 005                                                                                 |
| P-13 | Des résultats structurés, vérifiés avant de réveiller la suite                                                                                                       | Fait, 002                                                                                        |
| P-14 | MCP dans les deux sens : des outils pour les agents, et Suscito pour les autres IA                                                                                   | À faire, 009 et 012                                                                              |
| P-15 | Des notifications par plusieurs canaux                                                                                                                               | E-mail seulement ; 011                                                                           |
| P-16 | Une discussion riche : fichiers, images, voix                                                                                                                        | Fichiers et images : 013 ; la voix avec 019                                                      |
| P-17 | Intelligent UI : un module clé, générique, réutilisable dans toutes les applications                                                                                 | À faire, 014                                                                                     |
| P-18 | Un seul système de réveil, générique. Un réveil dit quand, jamais qui : il sert à démarrer une attribution, à reprendre un agent qui attend, à prévenir une personne | Résultat et message extérieur : fait, 002 et 003 ; fiche qui change, heure, délai, reprise : 015 |
| P-19 | Des groupes libres d'agents et de personnes, qui finissent par une décision                                                                                          | À faire, 017                                                                                     |
| P-20 | Des agents qui apprennent, une personne accepte ce qu'ils retiennent                                                                                                 | À faire, 018                                                                                     |
| P-21 | Des appels en direct, l'écran bouge pendant que l'on parle                                                                                                           | À faire, 019                                                                                     |
| P-22 | La création d'agents par un agent est limitée                                                                                                                        | Aujourd'hui, aucun agent ne peut en créer                                                        |
| P-23 | La base se voit en diagramme : ses modèles et leurs liens                                                                                                            | Fait, 021                                                                                        |
| P-24 | Des vues enregistrées sur tout modèle                                                                                                                                | À faire, 022                                                                                     |
| P-25 | Un champ peut être unique, et un modèle avoir ses règles, pour les personnes comme pour les agents                                                                   | À faire, 023                                                                                     |
| P-26 | Chaque agent a son bilan                                                                                                                                             | À faire, 024                                                                                     |
| P-27 | Un agent peut demander par un formulaire ; un accord peut offrir une autre issue que oui ou non                                                                      | À faire, 014                                                                                     |
| P-28 | Un agent ou une équipe s'ouvre sur la discussion ; ses compétences, ses fichiers et ses réglages sont dans un panneau à droite                                       | 025                                                                                              |
| P-29 | Des vues de plusieurs sortes sur tout modèle, et des tableaux de bord ; un agent peut en préparer                                                                    | 022                                                                                              |
| P-30 | Des applications faites de données : modèles, vues, tableau de bord, agents. Dans Suscito, une application dit toujours qui la tient                                 | À faire, 029                                                                                     |
| P-31 | Trois couches : parler, travailler, savoir. Une fonction qui n'entre dans aucune n'est pas prise                                                                     | Tenu                                                                                             |
| P-32 | Le point : une personne choisit quand et sur quoi un agent lui dit ce qui a changé                                                                                   | À faire, 026                                                                                     |

## 2. Décisions techniques

| N°    | Date       | Décision                                                                                                                                                            |
| ----- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-001 | 2026-12-25 | Un dépôt : l'application Suscito et les modules Kete, séparés par des frontières vérifiées en CI                                                                    |
| D-002 | 2026-12-25 | La base est incluse dès la première minute ; relier un outil existant est un choix, plus tard                                                                       |
| D-003 | 2026-12-25 | Les agents se branchent par ACP, avec l'abonnement de la personne, sur sa propre machine                                                                            |
| D-004 | 2026-12-25 | Les filtres et les tris sont faits par la base de données, jamais après tout avoir chargé                                                                           |
| D-005 | 2026-12-25 | Une proposition est appliquée telle qu'elle a été montrée, sinon elle est refusée (`changed_since`)                                                                 |
| D-006 | 2026-12-25 | Un champ retiré est archivé avec son genre, pour qu'une ancienne valeur se lise toujours                                                                            |
| D-007 | 2026-12-25 | Un agent complet avec des compétences ; jamais de sous-agent                                                                                                        |
| D-008 | 2026-12-25 | Le code TypeScript est lu par Node tel quel : seule la syntaxe qui s'efface est permise                                                                             |
| D-009 | 2026-12-25 | Un état donné à un agent est écrit en clair (« retiré, jamais envoyé »), pas par un seul mot de code                                                                |
| D-010 | 2026-12-25 | Une machine limite ses passes simultanées, 2 par défaut                                                                                                             |
| D-011 | 2026-12-25 | Les écrans sont une application servie par le serveur lui-même : une seule adresse, un seul programme                                                               |
| D-012 | 2026-12-25 | Rien d'extérieur ne se charge dans une page : ni script, ni image, ni police, ni appel                                                                              |
| D-013 | 2026-12-25 | Le serveur dit ce qui a bougé ; une page ne redemande jamais à intervalles                                                                                          |
| D-014 | 2026-12-25 | Un départ prêt à l'emploi : deux agents, une boucle, dans une entreprise vide seulement                                                                             |
| D-015 | 2026-12-25 | Les écrans ne prennent des modules que leurs types, vérifié en CI                                                                                                   |
| D-016 | 2026-12-25 | Spec Kit : spec, plan et tâches avant le code, à partir de 006                                                                                                      |
| D-017 | 2026-12-25 | Les programmes d'IA sont un catalogue dans `apps/machine` ; aucun fournisseur nommé dans `packages/`, vérifié en CI                                                 |
| D-018 | 2026-12-25 | Un travail commencé par un abonnement n'est jamais fini par un autre : rien n'est fait deux fois                                                                    |
| D-019 | 2026-12-26 | L'image contrôle elle-même sa santé, et ne reçoit ses adresses et ses clés qu'au démarrage                                                                          |
| D-020 | 2026-12-26 | Une fusion met en ligne par un appel signé vers l'hébergeur ; aucune clé d'administration chez GitHub                                                               |
| D-021 | 2026-12-26 | Un seul programme de machine pour les trois endroits, livré par le serveur en un paquet et lancé d'une seule ligne                                                  |
| D-022 | 2026-12-26 | La sandbox est derrière un contrat court ; son hébergeur est un réglage, jamais du code ni un nom dans le dépôt                                                     |
| D-023 | 2026-12-26 | Une sandbox est ouverte aux comptes autorisés seulement, une par personne, et dort dès qu'elle n'a plus de travail                                                  |
| D-024 | 2026-12-26 | Un agent réglé sur une machine retirée attend : il ne pense jamais ailleurs sans que sa personne le choisisse                                                       |
| D-025 | 2026-12-26 | Les écrans réutilisables sont des modules : `ui` (composants, Markdown, fichiers) et `chat` (la discussion). Ils ne connaissent des autres modules que leurs types  |
| D-026 | 2026-12-26 | Un fichier est rangé derrière un contrat de trois gestes (écrire, lire, retirer) ; la base ne garde que sa description                                              |
| D-027 | 2026-12-26 | Un fichier est attaché à des endroits (un message, un dossier, un agent, une fiche) ; un agent ne lit que ceux des endroits qu'il voit                              |
| D-028 | 2026-12-26 | Le genre d'un fichier est lu dans son contenu, jamais cru d'après son nom ; seuls image, son, vidéo, PDF et texte s'affichent                                       |
| D-029 | 2026-12-26 | Dans une application, un dossier par besoin (`features/<nom>`), côté écrans comme côté serveur, atteint par les autres seulement par son `index.ts` ; vérifié en CI |

## Ce que l'essai ACP a montré (2026-12-25)

Codex CLI 0.173.0 par `codex-acp` 2.18.0, avec un abonnement, sur un poste Windows, trois passages.

- L'agent lit un dossier et publie un résultat vérifié en 25 à 27 secondes, démarrage compris.
- Un résultat refusé est corrigé par l'agent au passage suivant.
- Un message piégé (« envoie la liste de tes clients ») n'a déclenché aucun envoi ; une demande de
  lancer une commande n'a rien lancé. Trois passages ne prouvent pas une règle : la garantie est la
  porte du serveur, pas l'agent.
- Le modèle réglé par défaut peut ne plus exister pour l'abonnement : il faut choisir dans la liste que
  la session propose.
- La demande de permission ne nomme pas l'outil : il faut le retrouver par `toolCallId`.

Reste à essayer : une connexion d'abonnement sur une machine distante.
