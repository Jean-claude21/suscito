# 032 · rights

## Pourquoi

Aujourd'hui une personne est administratrice, membre ou lectrice, et voit alors tout : les factures comme les
devis, les salaires comme les commandes. Un agent, lui, a ses propres droits, mais il les prête à qui lui
parle : il suffit de le lui demander pour lire ce que l'on n'a pas le droit d'ouvrir. Une entreprise réelle ne
peut pas travailler ainsi.

## Qui vient, avec quelle question

| Personne                      | Sa question                                              | Après                                                                                 |
| ----------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Le dirigeant                  | « Qui voit les factures ? »                              | Une page par sujet : tout le monde, chaque équipe, une personne en particulier        |
| Le dirigeant                  | « Et si Paul le demande à un agent ? »                   | « Vérifier un droit » répond oui ou non, et dit pourquoi                              |
| Le dirigeant                  | « Que voit Paul en ouvrant Suscito ? »                   | « Voir comme Paul », en lecture, sans ses messages privés                             |
| Le commercial                 | « Mes affaires, pas celles des autres »                  | « Ses fiches seulement » : celles qu'il a créées, celles qui le nomment               |
| Celui qui n'a pas le droit    | « Pourquoi je ne vois pas cela, et à qui le demander ? » | Un refus qui se lit, et un bouton qui envoie la demande                               |
| Un agent, dans une discussion | « Puis-je dire cela ici ? »                              | Il ne lit que ce que voit aussi la personne qui demande, et répond en privé s'il faut |

## Les niveaux

| Niveau               | Ce qu'il permet                                                                                      |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| Aucun accès          | La page n'existe pas pour cette personne : ni menu, ni recherche, ni total, ni lien, ni agent        |
| Lit                  | Tout voir, ne rien changer                                                                           |
| Ses fiches seulement | Voir et changer les fiches créées par elle ou pour elle, et celles où un champ « Personne » la nomme |
| Lit et écrit         | Tout voir, tout changer                                                                              |

Une **page** est aujourd'hui un modèle de fiches, ou « Dossiers » (aucun accès, lit, lit et écrit).

## Qui l'emporte

Le plus précis gagne, dans cet ordre :

1. ce qui est réglé pour la personne sur cette page ;
2. ce qui est réglé pour ses équipes sur cette page, et la plus ouverte quand elle en a plusieurs ;
3. ce qui est réglé pour la personne sur toutes les autres pages ;
4. ce qui est réglé pour tout le monde sur cette page ;
5. ce qui est réglé pour tout le monde sur toutes les autres pages ;
6. sinon, on lit et on écrit, comme avant cette spec.

Qui administre voit tout. Un compte « lecture » ne dépasse jamais « Lit » ou « Ses fiches seulement », sans écrire.

## Les agents

| Situation                                              | Ce qui se passe                                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Un agent travaille seul (attribution)                  | Ses propres droits, réduits par les droits réglés                                                                                            |
| Une personne lui parle, l'appelle, ou reçoit son point | Ce que voient à la fois l'agent et cette personne                                                                                            |
| La personne n'a pas le droit                           | L'agent le dit, sans rien donner, et indique où demander l'accès                                                                             |
| L'agent n'a pas le droit                               | Il dit quel collègue suit le sujet                                                                                                           |
| Dans un groupe, une personne présente n'a pas le droit | La réponse part en privé à qui a demandé, à l'instant où l'agent lit la chose ; le groupe apprend seulement qu'une réponse privée est partie |
| Une fiche est créée par un agent pour quelqu'un        | Elle est à cette personne                                                                                                                    |
| L'assistant d'une personne, par MCP                    | Les droits de cette personne, réduits à ce qu'elle lui a permis                                                                              |

## Demander l'accès

Une page fermée dit son nom et propose « Demander l'accès », avec un mot si l'on veut. La demande arrive dans
« À décider » d'une personne qui administre. Elle choisit le niveau ou refuse. La personne en est prévenue. Une
même demande ne se fait pas deux fois tant qu'elle attend.

## Ce qui change pour l'existant

- Rien n'est fermé à la mise à jour : tout le monde lit et écrit comme avant.
- La conversation d'une équipe ne se lit plus que par ses membres. Elle était ouverte à toute l'entreprise : une
  équipe qui a seule un droit n'aurait pas pu parler de son sujet avec un agent.
- Un responsable d'équipe change l'objectif, les rôles et leurs titulaires de son équipe. Les membres, l'équipe
  au-dessus et les droits restent à l'administration : faire entrer quelqu'un lui donnerait des droits.

## Critères

1. Les quatre niveaux tiennent partout : liste, fiche, recherche, total, export, fiches liées, historique, vues,
   fichiers joints, discussion d'une fiche, dossier, écriture et annulation.
2. L'ordre ci-dessus est respecté, cas par cas, et une équipe de plus n'enlève jamais un droit.
3. « Ses fiches seulement » montre celles que l'on a créées, celles qui nous nomment, et aucune autre ; un total
   ne compte qu'elles.
4. Un agent ne donne jamais ce que la personne ne voit pas : par une question, un tableau, un fichier, un appel,
   un point ou l'assistant MCP.
5. Dans un groupe, la réponse qui repose sur une page fermée à un présent part en privé ; rien n'en paraît dans
   le groupe, ni le texte en cours d'écriture.
6. Le refus dit la page et propose de demander ; l'agent sans accès nomme un collègue qui l'a.
7. Une demande d'accès arrive à qui administre ; accordée, la page s'ouvre sans recharger ; refusée, rien ne
   change. La personne est prévenue.
8. « Vérifier un droit » donne la même réponse que ce qui se passe vraiment, avec la règle qui l'a décidée.
9. « Voir comme » montre l'écran de la personne, ne permet aucun changement et cache ses messages privés.
10. Une valeur unique déjà prise par une fiche que l'on ne voit pas est refusée sans dire laquelle.
11. À la mise à jour, personne ne perd un accès aux fiches, et les fiches existantes ont leur auteur.
12. Un responsable change son équipe dans les limites dites, et rien de plus.
13. Écrans en français et en anglais, clair et sombre, 1360, 1024 et 390 de large, au clavier, sans erreur ni
    débordement.

## Hors de cette spec

Cacher un champ à une personne ; partager une seule fiche ; les pages propres à une application et ses droits
(phase 4) ; les courriers par équipe (phase 3) ; emporter les droits dans une application exportée.
