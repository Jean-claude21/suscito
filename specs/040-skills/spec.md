# 040 · Des compétences que l'on importe

Une compétence s'ajoute depuis un fichier, un dossier ou un lien. On la relit avant de la donner. L'agent en voit le nom
et l'ouvre quand il en a besoin.

## Pourquoi

| La question                                         | Avant                                                     | Après                                                   |
| --------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------- |
| « J'ai déjà une compétence dans un dossier »        | On recopie son texte à la main, ses documents sont perdus | On choisit le dossier, le .zip, le fichier ou l'adresse |
| « Qu'est-ce qu'elle va lui dire de faire ? »        | On le découvre après                                      | On lit tout avant, et on corrige                        |
| « Trois agents ont la même méthode, je la corrige » | Trois copies à corriger                                   | Une seule compétence, donnée à plusieurs                |
| « Cet agent a vingt compétences, il est lent »      | Il relit les vingt textes entiers à chaque message        | Il lit vingt lignes, et ouvre la bonne                  |
| « Elle contient un programme, il va se lancer ? »   | Rien ne le dit                                            | On le voit : Suscito ne lance jamais un programme joint |

## Une compétence

| Partie            | Ce que c'est                                                                            |
| ----------------- | --------------------------------------------------------------------------------------- |
| Son nom           | Unique dans l'entreprise                                                                |
| Quand s'en servir | Une ou deux phrases : c'est avec elles que l'agent choisit de l'ouvrir                  |
| La méthode        | Un texte mis en forme, comme les autres longs textes                                    |
| Ses documents     | Ce que la méthode cite : une liste, un modèle, un exemple. L'agent les lit s'il le faut |
| Son origine       | L'adresse d'où elle vient, quand elle vient d'un lien                                   |
| À qui elle est    | À des agents, à des équipes, ou à toute l'entreprise                                    |

## Ajouter

| Chemin   | Ce qui se passe                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------- |
| Écrire   | Le nom, quand s'en servir, la méthode                                                                             |
| Importer | Un fichier `.md`, un `.zip`, un dossier entier, ou un lien. Puis on relit, on corrige, on choisit à qui la donner |
| Déjà ici | Les compétences de l'entreprise que cet agent ou cette équipe n'a pas encore                                      |

Un dossier suit la forme répandue : un `SKILL.md`, dont l'en-tête dit `name` et `description`, et les fichiers qu'il
cite. Un lien mène à un dépôt, à un de ses dossiers, à un fichier `.md` ou à un `.zip`.

## Règles

| Situation                                 | Ce qui se passe                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| Rien n'est encore relu                    | Rien n'est donné à personne                                                                 |
| Un programme est dans le dossier          | Il est montré comme tel. Suscito ne le lance jamais ; l'agent peut seulement le lire        |
| Le dossier contient plusieurs compétences | On choisit laquelle                                                                         |
| Pas de `SKILL.md`                         | Le seul fichier `.md` est pris ; s'il y en a plusieurs, on le dit et rien n'est importé     |
| Trop lourd, trop de fichiers, lien fermé  | On lit pourquoi, et quoi faire                                                              |
| Un lien vers le réseau du serveur         | Refusé, comme pour les services reliés                                                      |
| Un agent travaille                        | Il voit le nom de chaque compétence et quand s'en servir ; il ouvre celle qu'il lui faut    |
| Une compétence qu'il n'a pas              | Il ne peut ni la voir ni l'ouvrir, ni lire ses documents                                    |
| Retirer d'un agent ou d'une équipe        | Elle reste dans l'entreprise, on peut la redonner                                           |
| Supprimer                                 | Elle est retirée à tous, après avoir dit à combien                                          |
| Qui mène une équipe sans administrer      | Donne et retire les compétences de son équipe ; ne corrige que celles qui ne sont qu'à elle |
| Les compétences déjà écrites              | Gardées, données aux mêmes ; deux textes identiques du même nom n'en font plus qu'une       |

## Critères

1. Un `SKILL.md`, un `.zip`, un dossier et un lien donnent la même compétence : nom, quand s'en servir, méthode, documents.
2. Avant d'ajouter, on lit et on corrige ; rien n'est donné tant qu'on n'a pas validé, et un programme est signalé.
3. L'agent reçoit le nom et l'usage de ses compétences, jamais leur texte ; il ouvre celle qui sert et suit sa méthode.
4. Il lit un document de sa compétence ; il n'ouvre pas celle d'un autre.
5. Une compétence donnée à deux agents se corrige une fois. On voit à qui elle est.
6. Donnée à une équipe ou à toute l'entreprise, chacun de ses agents l'a.
7. Un lien fermé, trop lourd, sans compétence ou vers le réseau du serveur est refusé, et l'on sait pourquoi.
8. Ce qui existait est gardé après la mise à jour ; une application partagée emporte et repose ses compétences.
9. Qui mène une équipe règle les siennes, qui lit seulement lit.
10. Au clavier, en français, en anglais, clair, sombre, ordinateur, tablette, téléphone : captures relues.
