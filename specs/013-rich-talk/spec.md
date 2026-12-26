# 013 · rich-talk

## Pourquoi

On ne parle aux agents qu'en texte brut. On ne peut ni montrer une image, ni donner un document, ni en
recevoir un. Pendant qu'un agent travaille, on ne voit rien. Et le chat est écrit pour cet écran seul.

## Ce que l'on peut faire

- Joindre des fichiers à un message : bouton, glisser, coller. Les images se voient, les documents
  s'ouvrent.
- L'agent lit ces fichiers : texte, PDF, Word, Excel, image. Il peut aussi rendre un document.
- Une réponse mise en forme se lit comme telle : titres, listes, tableaux, code. Rien n'y est exécuté.
- Pendant le travail, on voit ce que l'agent fait : il lit le dossier, il cherche dans la base.
- Les messages sont groupés par personne et par jour ; on peut copier ; on n'est jamais ramené en bas
  pendant qu'on lit plus haut.

## Les modules

- `@kete/files` : un fichier, ses endroits, son texte. Le rangement est un contrat.
- `@kete/ui` : les composants de base, le lecteur de Markdown, le lecteur de fichiers.
- `@kete/chat` : la discussion et l'écriture. Comme `ui`, il reçoit des données et des gestes ; il ne
  connaît ni adresse, ni requête, ni agent.

L'application est rangée par besoin (`features/`), côté écrans et côté serveur (D-029).

## Critères

1. Un fichier d'une entreprise ne se lit ni depuis une autre, ni sans compte.
2. Le genre est lu dans le contenu : une page web nommée `photo.png` n'est jamais affichée, elle se
   télécharge.
3. Un message peut porter jusqu'à 10 fichiers, de 20 Mo chacun ; au-delà, un refus clair. Un message
   peut n'être fait que de fichiers.
4. L'agent liste les fichiers du dossier et lit un PDF, un Word, un Excel, un texte et une image. Il ne
   lit pas un fichier d'un autre dossier.
5. Un document rendu par l'agent apparaît dans sa réponse et s'ouvre.
6. Ce que fait l'agent s'affiche pendant qu'il le fait, sans interroger la base.
7. Le Markdown s'affiche ; une balise ou un lien piégé reste du texte.
8. Un fichier envoyé puis jamais joint est effacé après un jour.
9. Clair et sombre, ordinateur et téléphone, clavier, français et anglais.
10. En ligne : un vrai agent lit un vrai document joint et répond avec ce qu'il contient ; le fichier
    survit à une nouvelle mise en ligne.

## Hors de cette spec

La voix (019), les pièces que l'on corrige sur place (014), la place de la discussion à l'écran (025).
