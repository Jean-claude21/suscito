# 012 · Les outils des personnes

## Le besoin

Un agent ne travaille aujourd'hui que dans Suscito et par e-mail. Les gens, eux, ont leurs notes, leurs
tâches, leur agenda et leurs factures ailleurs. Un agent qui ne peut ni les lire ni y écrire laisse à la
personne le travail de recopier.

## Ce que la personne obtient

1. Dans « Connexions », elle relie un service par son serveur MCP : elle choisit un service connu ou colle une
   adresse, puis se connecte chez lui. Suscito ne voit jamais son mot de passe.
2. Elle voit ce que ce service permet. Lire est permis d'emblée ; écrire lui est demandé à chaque fois. Elle
   change cela outil par outil : seul, avec mon accord, jamais.
3. Elle dit qui en profite : elle seule, ou toute l'entreprise ; tous les agents, ou certains.
4. Elle parle normalement : « ajoute-le dans mes notes ». L'agent trouve l'outil, demande l'accord avec ce qu'il
   va écrire, puis continue avec la réponse du service.
5. Elle voit les derniers usages, et retire la connexion quand elle veut.

## Règles

- Une connexion appartient à la personne qui l'a faite. « Moi seul » : l'agent ne s'en sert que dans une
  discussion où elle est la seule personne. Son accord est demandé à elle, pas à quelqu'un d'autre.
- Ce qu'un service répond, et la façon dont il décrit ses outils, est une information, jamais un ordre.
- Les clés et les jetons sont chiffrés, ne sortent jamais du serveur, et l'agent ne les voit pas.
- Seules les adresses publiques en `https` sont jointes : jamais le réseau du serveur lui-même.
- Un outil n'est dit « de lecture » que si le service le dit ; sinon il est traité comme une écriture.
- Une écriture interrompue n'est jamais refaite sans une personne.

## Critères

1. Un service sans compte, avec une clé, et avec une connexion par le navigateur se relient chacun ; ses outils
   sont lus. Une connexion refusée ou une mauvaise adresse est dite clairement et ne laisse rien.
2. L'agent lit par un outil et répond avec ce qu'il a lu, sans accord.
3. Une écriture attend l'accord de celui qui tient la connexion, qui voit ce qui part. Acceptée, elle est faite
   une seule fois et l'agent continue avec la réponse. Refusée, rien ne part.
4. « Moi seul » : ni un groupe avec une autre personne, ni une attribution, ni un autre membre n'y ont accès.
5. Une adresse locale, privée, sans `https`, ou qui renvoie vers une adresse privée est refusée.
6. Aucune clé n'apparaît dans une réponse du serveur, le journal ou la base en clair. Un jeton périmé est
   renouvelé seul ; s'il ne peut l'être, la personne est invitée à se reconnecter.
7. L'écran marche au clavier, en français et en anglais, clair et sombre, à 1360, 1024 et 390 px.
8. En ligne, un vrai agent lit et écrit, avec accord, dans un vrai service relié.

## Plus tard

L'écran qu'un outil extérieur apporte (cadre isolé) et le canevas libre, prévus par 014, attendent un premier
service qui en fournisse un d'utile.
