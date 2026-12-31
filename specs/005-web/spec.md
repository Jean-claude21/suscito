# 005 — Les écrans

**Branche** : `005-web` | **Créée** : 2026-12-25 | **État** : dans `staging`

> Mise au format Spec Kit le 2026-12-25, **après le code** : au départ, seuls les critères étaient écrits
> avant les essais. Les récits et les exigences décrivent ce qui est fait.

Tout ce que le moteur fait, à l'écran.

## Récits

### Récit 1 — Décider (P1)

Ce qui attend la personne est en premier ; elle accepte, corrige ou renvoie.

1. **Étant donné** un message collé, **quand** l'agent a fini, **alors** la demande apparaît sans recharger.

### Récit 2 — Comprendre (P1)

Le dossier dit chaque étape ; le schéma se dessine seul.

1. **Étant donné** une nouvelle attribution, **alors** le schéma montre ses liens.

### Récit 3 — Commencer sans rien concevoir (P1)

Un départ installe deux agents et une boucle.

1. **Étant donné** une entreprise vide, **alors** deux gestes suffisent pour voir une boucle.

### Récit 4 — Régler (P2)

Agents, droits, base, membres, machine.

1. **Étant donné** un lecteur, **alors** aucun geste qu'il n'a pas n'est montré.

## Exigences

- **FR-001** : Français et anglais, clair et sombre, 390 à 1360 px, clavier.
- **FR-002** : Une page ne redemande jamais à intervalles.
- **FR-003** : Rien d'extérieur ne se charge.
- **FR-004** : Pages légales réelles, liées au pied de chaque page publique.

## Critères et résultats

Les écrans suivent la maquette validée. Un écran ne montre que ce que le moteur fait : ni appel, ni
groupe, ni progrès mesuré tant qu'ils n'existent pas.

### Pour qui

| Profil           | Vient pour                                 | Trouve en                         |
| ---------------- | ------------------------------------------ | --------------------------------- |
| Dirigeant        | Savoir ce qui attend sa décision           | 0 geste : Aujourd'hui             |
| Débutant         | Voir la boucle tourner sans rien concevoir | 2 gestes : le départ, un message  |
| Employé          | Faire ce qui lui est attribué              | 1 geste : la demande, son bouton  |
| Méfiant          | Savoir ce qu'un agent peut faire sans lui  | 2 gestes : l'agent, ses droits    |
| Lecteur          | Suivre sans rien changer                   | Les mêmes écrans, sans les gestes |
| Sur un téléphone | Accepter une réponse entre deux portes     | 1 geste depuis l'e-mail reçu      |

### Écran par écran

| Écran           | Question à laquelle il répond          | Geste principal         | Vide                                        | Panne ou attente                              |
| --------------- | -------------------------------------- | ----------------------- | ------------------------------------------- | --------------------------------------------- |
| Aujourd'hui     | Qu'est-ce qui m'attend ?               | Accepter, corriger      | Les premiers pas, cochés au fur et à mesure | Machine absente ou déconnectée, dite en haut  |
| Discussions     | Où parler à un agent ?                 | Écrire                  | Choisir un agent                            | L'agent réfléchit, ou attend sa machine       |
| Dossiers        | Où en est chaque affaire ?             | Ouvrir                  | Comment naît un dossier                     | Ce qui attend quelqu'un est en premier        |
| Un dossier      | Que s'est-il passé, et pourquoi ?      | Répondre à la demande   | Rien ne s'est encore réveillé               | L'échec, sa raison, réessayer ou passer       |
| Schéma          | Comment l'entreprise tourne-t-elle ?   | Ajouter une attribution | Le schéma se dessine tout seul              | Un réveil que personne ne fournit             |
| Une attribution | Qui, réveillé par quoi, rend quoi ?    | Enregistrer             |                                             | Le résultat est déjà pris par une autre       |
| Base            | Que sait-on, et d'où cela vient ?      | Ouvrir, corriger        | Créer un premier modèle                     | Quelqu'un a écrit entre-temps                 |
| Une fiche       | D'où vient cette valeur ?              | Corriger, confirmer     |                                             | Annuler un changement                         |
| Un agent        | Comment travaille-t-il, que peut-il ?  | Régler ses droits       |                                             | Il a des attributions : il ne peut pas partir |
| Connexions      | Comment les messages et l'IA entrent ? | Relier sa machine       | La commande à lancer, une seule fois        | Abonnement déconnecté, limite atteinte        |
| Administration  | Qui est là, qu'a-t-on changé ?         | Inviter                 | Seul pour le moment                         | Il reste toujours un administrateur           |

### Critères, écrits avant les essais

Preuve : `apps/web/e2e/`, un vrai navigateur, un vrai serveur, une vraie base, sur ordinateur (1360 px)
et sur téléphone (390 px).

| N°  | Critère                                                                                                             | État   |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | Créer un compte : mot de passe deux fois, affiché ou masqué, conditions à accepter avec leurs liens                 | réussi |
| 2   | Mot de passe oublié, de la demande à la connexion                                                                   | réussi |
| 3   | Installer le départ, coller un message, voir la demande arriver sans recharger, la corriger, l'accepter : elle part | réussi |
| 4   | Le dossier montre chaque étape, qui l'a faite et ce qui l'a réveillée                                               | réussi |
| 5   | Refuser avec une remarque relance l'agent avec cette remarque                                                       | réussi |
| 6   | Parler à un agent et lire sa réponse sans recharger ; le brouillon survit à un changement de page                   | réussi |
| 7   | Le schéma dessine les liens réels ; ajouter une attribution l'y fait apparaître                                     | réussi |
| 8   | La base : créer un modèle, une fiche, corriger, voir la source, annuler, exporter                                   | réussi |
| 9   | Droits d'un agent : ce qu'il fait seul, sur accord, jamais                                                          | réussi |
| 10  | Inviter ; la personne invitée arrive dans l'entreprise ; un lecteur ne voit aucun geste qu'il n'a pas               | réussi |
| 11  | Machine absente : les écrans le disent, et disent quoi faire                                                        | réussi |
| 12  | Français et anglais partout, choix en haut de chaque page publique, gardé ; clair et sombre                         | réussi |
| 13  | Pages légales réelles, liens au pied de chaque page publique ; le logo mène à l'accueil                             | réussi |
| 14  | Aucun débordement en 390, 1024 et 1360 px ; contraste d'au moins 4,5 ; aucune erreur dans la console                | réussi |
| 15  | Tout se fait au clavier ; Échap ferme ; les noms des boutons sont dits                                              | réussi |

### Ce que les essais ont donné (2026-12-25)

21 essais dans un vrai Chrome (`pnpm --filter @suscito/web e2e`) : `accounts` (1, 2, 12, 13), `loop`
(3 à 6, 11), `design` (7, 8, 9), `people` (10), `look` (14, 15). L'aspect est mesuré sur 24 pages, en
cinq réglages : 1360 px clair et sombre, 1024 px, 390 px clair et sombre.

Défauts trouvés par ces essais, et corrigés :

- Une discussion cassait la page : les navigateurs récents rendent une promesse au défilement, que
  React prenait pour un nettoyage.
- Ce qui se passait entre la lecture des données et l'ouverture de la ligne directe était perdu : une
  machine éteinte à cet instant restait affichée reliée.
- Une fenêtre s'ouvrait avec le bouton « Fermer » choisi : écrire au clavier ne remplissait rien.
- « Claire Dubois <claire@…> », tel qu'on le copie d'un mail, était refusé.
- Un nouveau modèle exigeait un deuxième champ.
- Une adresse très longue débordait sur un téléphone.

**Pas essayé ici** : un vrai agent derrière ces écrans (il l'a été sans eux, spec 004), un autre
navigateur que Chrome, un vrai téléphone, un lecteur d'écran, plus de quelques fiches à la fois.
