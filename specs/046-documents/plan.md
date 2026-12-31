# Plan · 046-documents

- `packages/paper`, module qui ne connaît ni la base ni l'entreprise : reçoit un document décrit (titre, destinataire, faits,
  textes, tableaux, totaux, pied), rend des pages faites de traits et de textes placés (`layout`), puis les octets d'un PDF
  (`pdfOf`, avec pdfkit et la police Inter, licence OFL). La même mise en page sert à l'écran.
- `apps/server/src/features/papers/` : tables `letterheads` et `papers`, `sent_papers` (RLS forcée), une fiche devient un
  document (`describe.ts`), adresses, envoi, outil `make_document` pour les agents.
- `send_message` accepte des fichiers ; le service d'e-mail les joint.
- Écran `features/papers/` : la page du document (dessinée en SVG), la fenêtre d'envoi, la partie « Documents » de Configurer.
- Essais : mise en page (coupures, pages), texte relu dans le PDF, droits, envoi une seule fois, agent ; navigateur sur les
  dix critères.
