# Feuille de route de Suscito

Écrite le 25 décembre 2026, **après** les specs 001 à 005 : jusque-là, l'ordre n'était écrit nulle part.
À partir de 006, chaque spec suit la méthode de la [constitution](../.specify/memory/constitution.md).

020 et 021 passent avant 006, à la demande de l'auteur : elles gardent leur numéro.

✅ dans `staging` · 🔨 en cours · ⏳ à faire. La production existe, porte fermée : seules des adresses invitées y entrent.

Le 26 décembre 2026, l'ordre a changé : les modules génériques et la refonte sont passés devant.

Le 28 décembre 2026, une maquette cliquable de tout le produit a été acceptée. Elle donne les phases
ci-dessous. Le 29 décembre 2026, une phase « Objectifs et apprentissage » a été ajoutée avant l'entreprise complète, et
les modèles d'entreprise à la fin de celle-ci ; rien n'a été retiré. Les specs déjà prévues gardent leur numéro.
Les phases 1 à 4 sont en ligne.

## P0 · Le moteur

| Spec                                         | Ce que cela apporte                                                   | État |
| -------------------------------------------- | --------------------------------------------------------------------- | ---- |
| [001 base](../specs/001-base/spec.md)        | Modèles, fiches, sources, historique qui s'annule                     | ✅   |
| [002 work](../specs/002-work/spec.md)        | Attributions, dossiers, faits qui réveillent, accords                 | ✅   |
| [003 server](../specs/003-server/spec.md)    | Comptes, entreprises, rôles, arrivée des messages, machine, porte MCP | ✅   |
| [004 agent](../specs/004-real-agent/spec.md) | La boucle entière avec un vrai agent                                  | ✅   |

## P1 · Les écrans

| Spec                                | Ce que cela apporte                                                              | État |
| ----------------------------------- | -------------------------------------------------------------------------------- | ---- |
| [005 web](../specs/005-web/spec.md) | Aujourd'hui, discussions, dossiers, schéma, base, agents, comptes, pages légales | ✅   |

## P2 · Pour de vrai

| Spec                                                  | Ce que cela apporte                                                                                                                             | État |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [020 any-agent](../specs/020-any-agent/spec.md)       | N'importe quel programme ACP : Antigravity et Codex éprouvés, plusieurs abonnements à la suite                                                  | ✅   |
| [021 base-diagram](../specs/021-base-diagram/spec.md) | Le diagramme de la base : les modèles, leurs champs, leurs liens                                                                                | ✅   |
| [006 online](../specs/006-online/spec.md)             | Staging en ligne, vrais e-mails, mise à jour à chaque fusion                                                                                    | ✅   |
| [007 places](../specs/007-places/spec.md)             | Où pensent les agents : ordinateur, serveur de la personne, ou sandbox fournie. Plusieurs machines par personne, un abonnement choisi par agent | 🔨   |
| [008 volume](../specs/008-volume/spec.md)             | Une réponse qui commence vite et se lit pendant qu\'elle s\'écrit ; trente messages avec un vrai agent, et le taux de réussite mesuré           | ✅   |

## P3 · Relier

| Spec                                                      | Ce que cela apporte                                                                                       | État |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---- |
| [009 outside-access](../specs/009-outside-access/spec.md) | Une autre IA travaille dans Suscito par MCP, avec ses droits et sa trace                                  | ✅   |
| [010 mail-in](../specs/010-mail-in/spec.md)               | Une adresse e-mail à soi fait entrer les messages                                                         | 🔨   |
| [011 channels](../specs/011-channels/spec.md)             | Être prévenu ailleurs que par e-mail, choisir quoi et quand                                               | ✅   |
| [012 tools](../specs/012-tools/spec.md)                   | Chacun relie ses services (notes, tâches, boutique) par MCP ; un agent y lit, et demande avant d'y écrire | ✅   |

## P4 · Mieux travailler ensemble

| Spec                                                      | Ce que cela apporte                                                                                                                                                                                    | État |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| [013 rich-talk](../specs/013-rich-talk/spec.md)           | Module `files` (images, documents, lus et écrits par les agents) et module `ui` : une discussion avec fichiers, mise en forme, et ce que l'agent est en train de faire. La voix vient avec 019         | ✅   |
| [014 intelligent-ui](../specs/014-intelligent-ui/spec.md) | Module réutilisable : l'agent répond ou demande par des pièces que l'on corrige sur place, formulaire compris. Un accord offre d'autres issues, comme « garder en brouillon »                          | ✅   |
| [015 wakes](../specs/015-wakes/spec.md)                   | Un seul système de réveil, le même partout : un résultat, un message, une fiche qui change, une heure, un délai. Il démarre une attribution, reprend un agent qui attend, prévient une personne        | ✅   |
| [016 dry-run](../specs/016-dry-run/spec.md)               | Essayer une boucle à blanc avant de la mettre en service                                                                                                                                               | ✅   |
| [023 base-rules](../specs/023-base-rules/spec.md)         | Champ unique et règles de validation, essayées sur de vraies fiches ; elles tiennent pour les personnes et pour les agents                                                                             | ✅   |
| [024 agent-review](../specs/024-agent-review/spec.md)     | Le bilan de chaque agent : passages, durée, échecs, consommation quand le programme la donne                                                                                                           | ✅   |
| [025 agent-first](../specs/025-agent-first/spec.md)       | Un agent ou une équipe s'ouvre sur la discussion ; à côté, ce que la discussion contient, puis ce que l'agent sait ; tous les fichiers de l'entreprise, classés ; les équipes et ce qu'elles partagent | ✅   |

## P5 · Plus loin

| Spec                                                  | Ce que cela apporte                                                                                                                                                                                                           | État |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [017 groups](../specs/017-groups/spec.md)             | Le fil de l'entreprise : personnes et agents se parlent, à deux ou en groupe ; chaque message prévient les agents présents, qui répondent, agissent ou se taisent ; une conversation privée le reste                          | ✅   |
| [022 views](../specs/022-views/spec.md)               | Des vues enregistrées sur tout modèle (table, colonnes, calendrier, frise, galerie, graphique, chiffre), avec filtres et ordre ; des tableaux de bord, pour l'entreprise ou une équipe ; un agent demande un compte à la base | ✅   |
| [018 knowledge](../specs/018-knowledge/spec.md)       | Ce qu'un agent apprend, avec sa source, relu par une personne                                                                                                                                                                 | ✅   |
| [019 calls](../specs/019-calls/spec.md)               | Parler de vive voix à un agent, pendant que l'écran bouge                                                                                                                                                                     | ✅   |
| [026 briefing](../specs/026-briefing/spec.md)         | Le point : quand on le choisit, un agent lit ce qui a changé et l'apporte, avec de quoi agir ; « utile » ou « pas utile »                                                                                                     | ✅   |
| [027 initiative](../specs/027-initiative/spec.md)     | Entre deux points, un agent signale un problème et propose un geste ; il se tait quand il n'a rien d'utile à dire                                                                                                             | ✅   |
| [028 phone](../specs/028-phone/spec.md)               | Suscito s'installe sur le téléphone et prévient                                                                                                                                                                               | ✅   |
| [029 apps](../specs/029-apps/spec.md)                 | Une application : des modèles, des vues, un tableau de bord et les agents qui la tiennent ; elle s'exporte et s'installe                                                                                                      | ✅   |
| [030 rich-records](../specs/030-rich-records/spec.md) | Des fiches complètes : lignes et totaux, numéro, valeurs de départ, sections et champs selon la réponse, fiche figée, pièces jointes, fiches liées, discussion ; des blocs prêts à poser                                      | ✅   |

## Phase 1 · La structure et les droits

Tout le reste s'appuie dessus : qui est là, dans quelle équipe, avec quel rôle, et ce que chacun voit.

| Spec                                                  | Ce que cela apporte                                                                                                                                                                                 | État |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [031 teams](../specs/031-teams/spec.md)               | Une équipe a un responsable, des rôles, une équipe au-dessus, un objectif et ses attributions ; le rôle et l'équipe de chacun se lisent partout                                                     | ✅   |
| [032 rights](../specs/032-rights/spec.md)             | Droits par équipe, par personne, par page et « ses fiches seulement » ; un agent ne donne jamais plus que ce que voit la personne qui demande ; refus clair, demande d'accès, « vérifier un droit » | ✅   |
| [033 menu](../specs/033-menu/spec.md)                 | Deux barres et le moins d'entrées possible, épinglés, menu selon la personne, Administration à part                                                                                                 | ✅   |
| [034 organisation](../specs/034-organisation/spec.md) | L'organigramme dessiné depuis la structure réelle, en branches ou en cercle, avec ce que les équipes se donnent ; des projets avec objectif, étapes et membres de plusieurs équipes                 | ✅   |

Laissé de côté en 032 : cacher un seul champ et partager une seule fiche (aucun cas réel ne l'a encore
demandé), emporter les droits dans une application exportée (avec les pages, en 043).

Laissé de côté en 033 : ranger les épinglés à la main (dix au plus se lisent d'un coup d'œil, dans l'ordre où
on les a mis) et l'organigramme, qui vient avec 034.

Laissé de côté en 034 : la discussion d'un projet (avec les canaux, en 036), un projet proposé par un agent depuis
une phrase (avec les accords que l'on corrige, en 042), les pages d'une application liées à un projet (en 043).

## Phase 2 · La discussion complète

| Spec                                                                  | Ce que cela apporte                                                                                                                                                                                                                                                           | État |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [035 who-answers](../specs/035-who-answers/spec.md)                   | Un agent nommé est le seul réveillé ; sinon celui qui a reçu de quoi répondre, sinon un choix, sinon l'agent du groupe ; la raison est montrée ; réponse en privé quand un présent n'a pas le droit. Mesuré : 47 bonnes réponses sur 50 vraies questions, en une demi-seconde | ✅   |
| [036 channels-and-threads](../specs/036-channels-and-threads/spec.md) | Canaux de discussion, d'annonces et privés ; fils, réactions, épingles, votes, recherche, nouveaux messages                                                                                                                                                                   | ✅   |
| [037 complete-messages](../specs/037-complete-messages/spec.md)       | Fiches jointes, messages mis en forme, « + » et « ⋯ » ; modifier, copier, supprimer le sien ; arrêter un agent, ce qu'il avait écrit reste                                                                                                                                    | ✅   |
| [038 voice-messages](../specs/038-voice-messages/spec.md)             | Des vocaux gardés avec leur texte, une réponse d'agent que l'on écoute, le résumé d'un appel dans la discussion                                                                                                                                                               | ✅   |

Laissé de côté en 036 : un canal sous une fiche (elle a déjà sa discussion), des sous-fils, un vote secret ou à
plusieurs choix, et des signes au choix de l'entreprise. Aucun ne manque à une discussion de travail.

Laissé de côté en 037 : l'éditeur mis en forme pendant que l'on écrit (avec l'éditeur unique, en 039 ; d'ici là, Ctrl B,
Ctrl I et le Markdown), l'historique des versions d'un message (l'ancien texte n'est pas gardé, exprès), retirer le
message d'un autre quand on administre, et joindre une fiche depuis « Aujourd'hui ».

Laissé de côté en 038 : un vocal de plus de trois minutes, un son plus léger (il est gardé sans compression, 2 Mo par
minute), demander de nouveau le texte d'un vocal qui n'a pas pu être écrit, une réponse lue sans qu'on le demande, et une
voix différente par agent.

À la fin de la phase 2, l'auteur essaie en staging avant de lancer la suite.

## Phase 3 · Des agents que l'on configure bien

| Spec                                                                      | Ce que cela apporte                                                                                                                         | État |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [039 markdown-field](../specs/039-markdown-field/spec.md)                 | Un seul éditeur mis en forme pour tous les longs textes : compétences, consignes, messages, pages                                           | ✅   |
| [040 skills](../specs/040-skills/spec.md)                                 | Importer une compétence par fichier, dossier ou lien, la relire avant de la donner ; l'agent en voit le nom et l'ouvre quand il en a besoin | ✅   |
| [041 agent-sheet](../specs/041-agent-sheet/spec.md)                       | La fiche d'un agent : outils, compétences, documents, consignes par parties, limites, activité                                              | ✅   |
| [042 approve-correct-refuse](../specs/042-approve-correct-refuse/spec.md) | Trois réponses à un accord : oui, non, ou « change ceci » ; l'agent rend une nouvelle version et montre ce qui a changé                     | ✅   |

Laissé de côté en 039 : une liste dans une liste avec la touche Tab (le texte la garde si on la colle), ajouter une ligne
ou une colonne à un tableau par un bouton, une image au milieu d'un texte, nommer une personne ou une fiche dans un long
texte, et écrire à plusieurs en même temps.

Laissé de côté en 040 : les documents d'une compétence ne voyagent pas avec une application (son texte, oui), un dépôt
privé, un autre site de code que GitHub, relire le lien plus tard pour y prendre une nouvelle version, et écrire une
compétence à partir d'une phrase (avec la rédaction des consignes, en 041).

Laissé de côté en 041 : la fiche d'une personne sous la même forme, régler un outil précis pour un seul agent (la limite
par outil est la même pour tous), donner un service qu'un autre a relié (il agit au nom de cette personne), et l'histoire
de tout ce qu'un agent a changé, avec l'historique de l'entreprise.

Laissé de côté en 042 : revenir à une version précédente, corriger à la main ce qui part vers un service relié ou ce qui
change la base, et un projet proposé par un agent depuis une phrase, que l'on corrigerait de la même façon : il attend les
pages et les projets de la suite.

## Phase 4 · Des applications solides

On ouvre une application comme on en ouvre une sur son téléphone : elle ne montre que ses pages. Ses tables et ses
réglages sont derrière « Configurer ». La maquette a été acceptée le 29 décembre 2026 : les écrans la suivent.

| Spec                                                      | Ce que cela apporte                                                                                                                                                                                       | État |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [043 pages](../specs/043-pages/spec.md)                   | La liste des applications, que l'on ouvre une par une ; une application faite de pages qui ont un but : accueil, liste avec la fiche à côté, étapes, calendrier, planning, galerie, résultats, formulaire | ✅   |
| [044 lists](../specs/044-lists/spec.md)                   | Filtres rapides avec leur nombre, tri, colonnes de chacun, chiffres qui ouvrent la liste qu'ils comptent                                                                                                  | ✅   |
| [045 in-and-out](../specs/045-in-and-out/spec.md)         | Importer un tableau sans doublon, exporter ce qui est montré, imprimer, selon les droits                                                                                                                  | ✅   |
| [046 documents](../specs/046-documents/spec.md)           | Un document PDF depuis une fiche : modèle par table, logo, couleur, envoi gardé, préparé aussi par un agent                                                                                               | ✅   |
| [047 agent-in-pages](../specs/047-agent-in-pages/spec.md) | L'agent à côté de la page, qui sait ce que l'on regarde ; des tâches prêtes sur chaque bloc ; montrer un élément du doigt et demander                                                                     | ✅   |
| [057 public-form](../specs/057-public-form/spec.md)       | Un formulaire rempli sans compte, par un lien ; ce qui arrive est une information, jamais un ordre                                                                                                        | ✅   |

Laissé de côté en 043 : les pages d'une application liées à un projet. Elles viennent avec les objectifs mesurés, en 054, qui
disent quelles fiches comptent pour un projet.

À la fin de la phase 4, l'auteur commence à s'en servir pour sa propre activité, un peu chaque jour.

## Phase 5 · Objectifs et apprentissage

Une tâche peut être faite sans avoir servi. Trois questions restent séparées : est-ce fait, est-ce que cela a eu un
effet, l'objectif est-il atteint ? Le moteur connaît « objectif », « mesure » et « pari », jamais un métier.

| Spec                                                                | Ce que cela apporte                                                                                                                                                                                                                      | État |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [054 measured-objectives](../specs/054-measured-objectives/spec.md) | Un objectif avance seul, calculé depuis les fiches : le résultat voulu et le levier que l'on contrôle ; engagement ou ambition ; un garde-fou ; une personne qui en répond, et qui peut le discuter                                      | ✅   |
| [055 bets-and-review](../specs/055-bets-and-review/spec.md)         | Un pari dit ce que l'on croit utile, avec son critère et la date de son bilan ; le verdict (a marché, n'a pas marché, trop tôt, on ne peut pas savoir), la décision, la leçon rendue aux agents ; la revue, avec un regard sur le dehors | ✅   |

Un agent propose un pari et attend l'accord ; il ne change ni l'objectif ni sa mesure. Le retour parle du travail, jamais
de la valeur d'une personne : aucun classement.

## Phase 6 · Une entreprise complète

Des modèles à installer et à modifier, faits de données. Jamais du code propre à un métier.

| Spec                                                                    | Ce que cela apporte                                                                                                                                                              | État |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [058 one-engine](../specs/058-one-engine/spec.md)                       | Un seul moteur pour ce qui se suit : étapes automatiques, conditions, attentes, accord avant ; la même suite se lit sur le dessin, dans l'application et sur la fiche            | ✅   |
| [048 sales](../specs/048-sales/spec.md)                                 | Clients, contacts, affaires, suivi, catalogue, devis, factures, paiements en plusieurs fois ; pour toutes les tables, des champs réunis depuis d'autres fiches                   | ✅   |
| [049 making-and-publishing](../specs/049-making-and-publishing/spec.md) | Commandes, planning, stock et achats proposés ; une application s'appuie sur les tables d'une autre, ou s'en passe                                                               | ✅   |
| [050 mail](../specs/050-mail/spec.md)                                   | Plusieurs adresses reliées et essayées ; les messages reçus, triés par les agents, la réponse préparée, l'envoi après accord ; la relance d'une facture part pour de bon         | ✅   |
| [051 relay-and-history](../specs/051-relay-and-history/spec.md)         | Se faire remplacer entre deux jours ; un historique réuni de l'entreprise ; les versions d'une fiche ; revenir sur le travail d'un agent                                         | ✅   |
| [056 company-models](../specs/056-company-models/spec.md)               | Partir d'une forme d'entreprise : quelques questions, tout relire, installer, modifier. Travailler seul d'abord, puis un métier très différent, sans changer une ligne du moteur | ✅   |

## Phase 7 · Ouvrir

| Spec                                                | Ce que cela apporte                                                                                                                           | État |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [059 invoices](../specs/059-invoices/spec.md)       | La taxe par taux, les avoirs, le rappel de ce qui est déjà facturé ; pour toutes les tables, des lignes regroupées et le numéro devant le nom | ✅   |
| [060 full-trials](../specs/060-full-trials/spec.md) | Une entreprise de démonstration parcourue par quatre rôles, et ce qui a été trouvé corrigé                                                    | ✅   |
| [061 wide-enough](../specs/061-wide-enough/spec.md) | Toutes les largeurs, et rien d'une fiche fermée dans un dossier                                                                               | ✅   |
| 052 real-trial                                      | Une vraie équipe pendant deux semaines, puis les corrections                                                                                  | ⏳   |
| [053 opening](../specs/053-opening/spec.md)         | Sécurité, supprimer une entreprise ou son compte, copies de nuit remises à l’essai, coûts vérifiés ; la production, avec l'accord de l'auteur | ⏳   |

## Phase 8 · Une entreprise qui s'améliore

Une personne corrige une fois, et l'entreprise s'en souvient. Rien ne change seul : l'agent propose, une personne
décide, et ce qui a été décidé se défait.

| Spec                                                            | Ce que cela apporte                                                                                                                                           | État |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| [062 skills-that-learn](../specs/062-skills-that-learn/spec.md) | Une correction devient une proposition de changer la compétence, que l'on essaie sur d'anciens travaux ; les versions, et combien de travaux ont été corrigés | ✅   |
| [063 earned-trust](../specs/063-earned-trust/spec.md)           | Ne plus demander là où les travaux d'un agent ne sont plus corrigés ; redemander de soi-même si les erreurs reviennent                                        | ✅   |
| [064 budget](../specs/064-budget/spec.md)                       | Un plafond de travaux par mois, pour l'entreprise et par agent, tenu par le serveur ; ce que les agents ont fait à côté de chaque objectif                    | ✅   |
| [065 first-days](../specs/065-first-days/spec.md)               | Des modèles dont les agents ont une méthode, une première compétence née d'une correction, et une page qui dit comment cela marche                            | ✅   |
| [066 landing](../specs/066-landing/spec.md)                     | Une première page qui montre la différence : un film, une correction à jouer, et une invitation à demander tant que la porte est fermée                       |

## Plus tard

Plusieurs entrées sur les mêmes données (portail d'un client, poste d'atelier), grandes entreprises, partage de
modèles, terminer un groupe par une décision votée si le vote de 036 ne suffit pas.

## Tenir cette feuille

Chaque spec passe à 🔨 quand sa branche s'ouvre et à ✅ dans la fusion qui la termine, avec ce qui a été laissé
de côté et pourquoi.
