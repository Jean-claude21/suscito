# Plan · 056-company-models

- **Un modèle est un fichier de données** (`features/company-models/shape.ts`), lu et refusé en entier comme celui d'une
  application : questions, chemin, agents, équipes, applications (chacune un `AppFile`), objectifs, exemple, premières choses.
  `when: { question: [réponses] }` dit pour quelles réponses un élément est là. Deux entrées de même clé, à des réponses
  différentes, donnent deux formes d'une même application.
- **Agents et équipes communs** : un `AppFile` du modèle les nomme par le même identifiant. `install()` reçoit ce qui est déjà
  fait et ne le refait pas. Ils sont créés d'abord, par la même fonction que ceux d'une application.
- **Une application dit d'où elle vient** : `from` dans son fichier, gardé dans `apps.origin` avec l'identifiant de chacune de ses
  tables. Le modèle retrouve ainsi une application déjà là, et s'appuie sur ses tables. Pour celles d'avant, par le nom.
- **Moins** : `less(file, tables)` retire des tables d'une application et tout ce qui en parlait ; `handedOver(file, agent)` rend
  à la personne le travail d'un agent. Les deux sur le fichier, avant d'installer.
- **Objectif de l'entreprise** : un troisième lieu, `company`, vu de tous, réglé par qui administre.
- **Lignes de départ** : un champ de lignes peut avoir une valeur de départ, comme les autres champs.
- **Exemple** : écrit comme une importation, il ne réveille rien. Le retirer suit les liens : ce qui mène à une fiche de l'exemple
  part avec elle, dans un seul changement que l'on peut annuler.
- **Premiers pas** : table `company_starts`. Ce qui est fait se lit dans la base, le reste est noté quand on l'ouvre.
- **Écrans** : `features/company-models` (choix, réponses et relecture), carte d'Aujourd'hui, menu Entreprise.
