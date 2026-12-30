# 056-company-models · Partir d'une forme d'entreprise

## Le besoin

Quelqu'un arrive avec une entreprise vide. Il ne sait pas quelles applications prendre, ni ce qui les
relie. Il faut pouvoir répondre à quelques questions, voir tout ce qui sera installé, en retirer, puis
travailler le jour même. La même mécanique doit servir à une personne seule, à un atelier et à une
association qui n'a rien à voir, sans rien de propre à un métier dans le moteur.

Aujourd'hui, on installe une application à la fois. Rien ne donne ensemble des applications, des agents
communs, des équipes, des objectifs et un exemple.

## Critères

Chacun est « réussi » ou « échoué ».

### Choisir et répondre

1. Entreprise, Modèles d'entreprise : au moins trois formes, dont « Je travaille seul » et une
   association. L'entreprise vide propose d'en partir, dès Aujourd'hui.
2. Au plus quatre questions, chacune à choix. Aucune question sans effet : pour chaque question de
   chaque modèle, changer la réponse change ce qui est montré.
3. Seul qui administre l'entreprise peut ouvrir ces pages et installer.

### Relire avant d'installer

4. On voit le chemin d'une demande, les applications, les agents et leurs limites, les équipes, les
   objectifs. Rien n'existe avant « Installer ».
5. Une application, un agent, une équipe ou un objectif se retire ; les trois premiers se renomment. Ce
   qui dépendait d'un élément retiré s'adapte : le travail d'un agent retiré revient à la personne, une
   étape vers une application retirée n'est pas créée.
6. Les limites montrées sont celles que le serveur applique, jamais une promesse écrite à côté.

### Installer

7. Tout s'installe d'un coup, ou rien. Un agent commun à deux applications n'est créé qu'une fois.
8. Les étapes entre deux applications marchent vraiment, et ne se font pas sur l'exemple au moment où il est écrit.
9. Une personne seule n'a ni équipe ni organigramme dans le menu ; ils viennent dès qu'une équipe ou une
   deuxième personne existe. Ses objectifs sont ceux de l'entreprise.
10. Les objectifs comptent de vraies fiches.
11. Ce que l'on ouvre à une équipe du modèle lui est ouvert, et rien d'autre : une personne invitée ne
    voit que ce que ses équipes voient.

### Les premiers jours

12. Aujourd'hui montre au plus cinq choses à faire, chacune sur une vraie page. Ce qui peut se vérifier se
    coche quand c'est fait, le reste quand on l'a ouvert. On peut ne plus les voir.
13. Un exemple, dit comme tel, se retire d'un geste, avec ce qui en est né. On voit la liste avant. Les
    fiches écrites à part restent. On peut l'annuler.

### Une entreprise qui existe déjà

14. Ce qui existe est gardé et dit : application, équipe, agent, objectif du même genre. Aucune fiche
    n'est changée, ni recopiée. Ce que le modèle ajoute s'appuie sur ce qui est là.
15. Installer deux fois le même modèle n'ajoute rien la deuxième fois.

### Partout

16. Les trois modèles passent par le même code. Aucun mot de métier dans `packages/`, aucun cas propre à un
    modèle hors de ses données.
17. Français et anglais, clair et sombre, 1360, 1024 et 390 de large, au clavier.

## Hors de cette spec

- Écrire soi-même un modèle d'entreprise, ou en échanger : plus tard, avec le partage.
- Retirer d'un geste tout un modèle : chaque application se retire déjà, avec ce qui reste et pourquoi.
