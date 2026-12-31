import type { LegalTexts } from './legal.tsx';

export const legalFr: LegalTexts = {
  notice: {
    lead: 'Qui édite Suscito, où sont vos données, et comment nous joindre.',
    parts: [
      [
        'Éditeur',
        'Suscito est un service en ligne édité par Kete (kete.digital), activité indépendante.',
        'Contact : contact@kete.digital',
      ],
      [
        'Hébergeurs et prestataires',
        '- Base de données : Neon, Inc., dans un centre de données à Francfort, Allemagne (Union européenne).',
        '- Serveur de l’application : Contabo GmbH, Aschauer Straße 32a, 81549 Munich, Allemagne.',
        '- Envoi des e-mails : Resend, Inc.',
      ],
      [
        'Propriété',
        'Le nom Suscito, ses textes et son interface appartiennent à Kete. Ce que vous y mettez vous appartient.',
      ],
      [
        'Signaler un contenu ou une faille',
        'Écrivez à contact@kete.digital en décrivant le problème.',
      ],
    ],
  },
  terms: {
    lead: 'Les règles entre Kete, qui édite Suscito, et vous qui l’utilisez. Elles s’appliquent dès la création de votre compte.',
    parts: [
      [
        'Le service',
        'Suscito reçoit des messages, les range dans des dossiers et une base, et fait préparer des réponses par des agents que vous réglez. Il est en construction : des fonctions changent encore. Aucun paiement n’est demandé aujourd’hui.',
      ],
      [
        'Votre compte',
        'Il est personnel. Gardez votre mot de passe pour vous. Si vous pensez que quelqu’un le connaît, changez-le avec « Mot de passe oublié » et écrivez-nous.',
      ],
      [
        'Vos agents',
        'Ils réfléchissent avec votre propre abonnement, sur votre propre machine, selon les conditions de ce fournisseur : à vous de les respecter.',
        'Un agent peut se tromper. Au départ, chaque envoi attend l’accord d’une personne. Si vous lui donnez le droit d’agir seul, vous répondez de ce qu’il envoie.',
      ],
      [
        'Ce qui est interdit',
        'Utiliser Suscito pour une activité illégale, pour des envois non sollicités, pour nuire à quelqu’un ou pour attaquer le service.',
      ],
      [
        'Vos données',
        'Ce que vous mettez dans Suscito vous appartient. Kete ne s’en sert que pour faire marcher le service. La base s’exporte en CSV à tout moment.',
      ],
      [
        'Disponibilité et responsabilité',
        'Kete fait de son mieux pour que Suscito marche sans interruption, sans pouvoir le garantir. Kete répond des dommages directs causés par un manquement prouvé à ses obligations, pas des dommages indirects.',
      ],
      [
        'Fin',
        'Vous pouvez demander la suppression de votre compte ou d’une entreprise à contact@kete.digital. Kete peut fermer un compte utilisé contre ces règles, après vous avoir prévenu quand c’est possible.',
      ],
      [
        'Changement des conditions',
        'Une nouvelle version est datée et vous est montrée à votre prochaine visite : vous l’acceptez pour continuer.',
      ],
      [
        'Droit applicable',
        'Le droit du pays où Kete exerce s’applique, sous réserve des règles obligatoires de votre pays. En cas de désaccord, nous cherchons d’abord une solution amiable pendant 30 jours.',
      ],
    ],
  },
  privacy: {
    lead: 'Ce que Suscito garde sur vous, pourquoi, et à qui il le confie. Cette page décrit ce que Suscito fait vraiment aujourd’hui.',
    parts: [
      [
        'Responsable',
        'Pour votre compte : Kete, contact@kete.digital. Pour ce qu’une entreprise met dans son espace, c’est elle qui est responsable, et Kete travaille pour elle : voir « Traitement des données ».',
      ],
      [
        'Ce qui est gardé sur votre compte',
        '- Votre nom et votre e-mail, pour ouvrir votre compte, vous montrer aux membres de vos entreprises et vous prévenir.',
        '- Votre mot de passe, jamais en clair : seulement son empreinte (scrypt).',
        '- Si vous demandez une invitation, votre adresse est envoyée par e-mail à Kete, qui s’en sert pour vous répondre. Elle n’est pas enregistrée dans Suscito, et vous pouvez en demander la suppression à contact@kete.digital.',
        '- Votre langue, vos rôles, et la personne qui vous remplace en votre absence.',
        '- La version des conditions que vous avez acceptée, et sa date.',
        '- Une empreinte de chaque session ouverte, 30 jours au plus.',
        '- Une empreinte de chaque lien de nouveau mot de passe, une heure, et de chaque invitation avec l’adresse invitée, sept jours.',
        '- Une empreinte de la clé de votre machine, et son état.',
        '- Pour chaque appareil où vous demandez à être prévenu : son nom, l’adresse que donne son navigateur et la clé qui chiffre pour lui. Effacés quand vous le retirez ou vous déconnectez.',
        '- Pour chaque assistant que vous laissez entrer : son nom, d’où il vient, ce qu’il peut faire et son dernier passage. Tout cela est effacé quand vous le retirez.',
        '- Pour chaque service que vous reliez : son adresse, la liste de ses outils, la clé ou l’autorisation qui l’ouvre, chiffrée, et ses derniers usages. Tout cela est effacé quand vous retirez le service.',
      ],
      [
        'Ce qui est gardé dans une entreprise',
        'Les messages reçus et envoyés, les dossiers, les discussions, les fichiers joints, les fiches et leur historique, les agents et leurs réglages. Tous ses membres peuvent les lire.',
        'Quand une entreprise ouvre un formulaire au public, ce que vous y répondez, sans compte, devient une fiche chez elle : c’est elle qui décide de son usage, et la page dit comment la joindre. Pour empêcher les envois en masse, l’adresse de votre connexion est comptée en mémoire pendant une heure. Elle n’est ni enregistrée ni montrée à l’entreprise.',
      ],
      [
        'À qui c’est confié',
        '- Neon garde la base, à Francfort. Contabo fait tourner l’application et garde les fichiers joints et les copies chiffrées de la base, en Allemagne. Resend achemine les e-mails, et reçoit ceux que l’on écrit à l’adresse de votre entreprise si vous en créez une. Si vous reliez un salon de votre messagerie, le titre et le début de ce qui vous attend y sont envoyés.',
        '- Google transforme votre voix en mots, parle pour l’agent, lit un message à voix haute et résume un appel, seulement quand vous appelez un agent, dictez, envoyez un vocal ou écoutez un message. Le son passe par notre serveur sans y être gardé, sauf un vocal que vous envoyez : il reste dans la discussion jusqu’à ce que vous le supprimiez ; ce que l’agent sait et lit pendant l’appel est envoyé à ce service. Les mots dits restent dans la discussion, comme si vous les aviez écrits.',
        '- Google lit aussi, dans une discussion à plusieurs où il y a un agent, les messages qui ne nomment personne : il dit à quel agent ils s’adressent. Il reçoit le message, les six précédents, les noms des participants et ce que chaque agent sait faire. Il ne reçoit rien d’une discussion à deux, ni entre personnes seulement.',
        '- Google rédige les consignes d’un agent ou une compétence, seulement quand vous le demandez en une phrase. Il reçoit cette phrase et, pour un agent, son nom, son rôle, la mission de ses équipes et ses consignes déjà écrites.',
        '- Le fournisseur de votre abonnement d’IA : quand un agent travaille, le contenu du dossier passe par votre machine et par ce service, sous votre propre compte chez lui.',
        '- Les services que vous reliez vous-même : ils reçoivent ce qu’un agent leur demande ou y écrit, en votre nom.',
        '- Les assistants que vous laissez entrer vous-même : ils reçoivent ce qu’ils lisent ici en votre nom, dans la limite que vous avez choisie.',
        '- Le service de notifications de votre navigateur (Google, Apple, Mozilla ou Microsoft), si vous demandez à être prévenu : il achemine un contenu chiffré qu’il ne peut pas lire.',
        'Kete ne vend aucune donnée et n’affiche aucune publicité.',
      ],
      [
        'Combien de temps',
        'Tant que votre compte ou l’entreprise existe. Une fiche supprimée reste dans l’historique, pour pouvoir annuler. Un fichier envoyé mais jamais joint à un message est effacé après un jour. Vous supprimez vous-même une entreprise (Administration, L’entreprise) ou votre compte (Votre compte) : tout ce qui est à elle ou à vous seul est effacé aussitôt. Une copie chiffrée de la base est faite chaque nuit, pour la retrouver après une panne, et gardée quatorze jours : ce que vous supprimez a disparu des copies au plus tard quinze jours après. Ce que vous avez écrit dans une entreprise qui continue y reste, sans votre adresse.',
      ],
      [
        'Vos droits',
        'Voir, corriger, recevoir, faire supprimer vos données, ou vous opposer à leur usage : écrivez à contact@kete.digital. Vous pouvez aussi saisir l’autorité de protection des données de votre pays.',
      ],
      [
        'Sécurité',
        'Les échanges sont chiffrés. Chaque entreprise est séparée des autres dans la base elle-même. Les mots de passe et les clés ne sont gardés que sous forme d’empreinte.',
      ],
    ],
  },
  cookies: {
    lead: 'Suscito ne suit personne. Il n’utilise que ce qu’il faut pour marcher, donc aucun bandeau.',
    parts: [
      [
        'La liste complète',
        '- suscito_session : vous garde connecté. 30 jours, effacé à la déconnexion.',
        '- suscito_lang : la langue choisie. Un an.',
        '- suscito_theme : clair ou sombre, si vous l’avez choisi. Un an.',
        '- suscito_company : la dernière entreprise ouverte, pour y revenir. Un an.',
        '- suscito_bar : la seconde barre du menu, ouverte ou repliée. Un an.',
        '- suscito_notices : que vous avez répondu « Pas maintenant » aux notifications. Un an.',
      ],
      [
        'Dans l’onglet',
        'Ce que vous êtes en train d’écrire reste dans votre navigateur jusqu’à l’envoi, la déconnexion ou la fermeture de l’onglet. Une application ouverte seule dans un onglet y est notée, pour y rester quand on recharge. Rien de cela n’est transmis.',
      ],
    ],
  },
  processing: {
    lead: 'Quand vous mettez dans Suscito des données sur vos clients ou vos contacts, vous en restez responsable. Kete les traite pour vous, selon ces règles.',
    parts: [
      [
        'Objet',
        'Recevoir, ranger, montrer et envoyer vos messages et vos fiches, sur vos instructions : celles que vous donnez dans l’application.',
      ],
      [
        'Données et personnes',
        'Celles que vous choisissez : le plus souvent nom, adresse, téléphone et contenu des messages de vos contacts, et ce qu’ils répondent à vos formulaires publics. Vous dites sur chaque formulaire à quoi servent les réponses. N’y mettez pas de données sensibles sans nécessité.',
      ],
      [
        'Ce à quoi Kete s’engage',
        '- N’utiliser ces données que pour le service.',
        '- Garder l’accès réservé à ceux qui en ont besoin, tenus à la confidentialité.',
        '- Séparer chaque entreprise des autres dans la base, et chiffrer les échanges.',
        '- Vous prévenir sans tarder si une violation de vos données est découverte.',
        '- Vous aider à répondre aux demandes des personnes concernées.',
        '- Supprimer ou rendre les données à la fin, à votre demande.',
      ],
      [
        'Sous-traitants',
        'Neon, Inc. (base, Francfort), Contabo GmbH (serveur, fichiers et copies chiffrées de la base, Allemagne), Resend, Inc. (e-mails), Google (voix des appels, des vocaux et de la dictée, lecture à voix haute, résumé des appels, si on s’en sert ; choix de l’agent qui répond dans une discussion à plusieurs ; rédaction de consignes et de compétences, à la demande). Un changement est annoncé sur cette page, avec une nouvelle date.',
        'Le fournisseur de votre abonnement d’IA n’est pas un sous-traitant de Kete : vous l’utilisez sous votre propre compte.',
      ],
      ['Une question, un contrôle', 'contact@kete.digital'],
    ],
  },
};
