import { BRAND } from '@/lib/brand';
import { formatDay, formatMoment, WITHDRAWAL_DAYS } from '@/lib/orders';
import { formatPrice, gigabytes, PLANS, type Tier } from '@/lib/plans';
import { NOTICE_DAYS } from '@/lib/retention';
import type { BuyerStrings, PlanWords } from './en';

/*
 * French puts a space before : ; ? ! and inside « », and the line must not break there. Those spaces, and the ones
 * between a number and its unit, are non-breaking (U+00A0). A test checks them.
 */

const { free, standard, pro } = PLANS;
const go = (bytes: number) => gigabytes(bytes, ' Go');

/** The names and wording of the website, in its dictionaries/fr.ts. */
const plans: Record<Tier, PlanWords> = {
  free: {
    name: 'Intime',
    summary: 'Pour tout essayer avec quelques amis avant le jour J.',
    features: [
      `${free.maxGuests} invités`,
      `${free.maxMedia} photos au total`,
      'Rendus argentiques et révélation programmée',
      'Cartes QR à imprimer et diaporama en direct',
      'Un ZIP de l’ensemble',
      `Photos en ligne pendant ${free.keptDays} jours`,
    ],
  },
  standard: {
    name: 'Signature',
    summary: 'Pour la plupart des mariages. Un paiement, un événement.',
    features: [
      `${standard.maxGuests} invités`,
      `Photos illimitées, dans ${go(standard.maxStorageBytes)} de stockage`,
      `Vidéos jusqu’à ${standard.maxVideoSeconds} secondes`,
      'Photos en ligne pendant 12 mois',
    ],
  },
  pro: {
    name: 'Week-end au domaine',
    summary: 'Pour les grandes listes, les longs week-ends et les souvenirs à garder.',
    features: [
      'Invités illimités',
      `${go(pro.maxStorageBytes)} de stockage`,
      'Livre d’or audio',
      `Vidéos jusqu’à ${pro.maxVideoSeconds} secondes`,
      'Original sans filtre conservé pour chaque photo au rendu argentique',
      'Cartes et galerie sans notre nom',
    ],
  },
};
const pass = (tier: Tier) => `Formule ${plans[tier].name}`;
const quoted = (title: string) => `« ${title} »`;

/** The words of article D. 221-5 of the French consumer code. */
const withdrawHere = 'Renoncer au contrat ici';

export const fr: BuyerStrings = {
  price: (cents) => formatPrice(cents, 'fr-FR'),
  day: (date, timeZone) => formatDay(date, 'fr', timeZone),
  moment: (date) => formatMoment(date, 'fr'),

  plans,
  pass,
  withdrawHere,
  yourOrders: 'Vos commandes',
  brings(from, to) {
    const included = {
      free: [],
      standard: [`Tout ce que contient ${plans.free.name} : rendus argentiques, révélation programmée, cartes à imprimer, diaporama en direct et ZIP`],
      pro:
        from === 'standard'
          ? [`Tout ce que contient ${plans.standard.name}`]
          : [`Tout ce que contiennent ${plans.free.name} et ${plans.standard.name}, comme les rendus argentiques, les cartes à imprimer et les photos illimitées`],
    };
    return [...included[to], ...plans[to].features];
  },

  footer: { label: 'Pied de page', withdraw: 'Renoncer à un contrat', account: 'Votre compte', terms: 'Conditions générales', privacy: 'Confidentialité', help: 'Aide' },

  table: {
    noCard: 'Sans carte bancaire',
    once: 'Une seule fois, par événement',
    everythingIn: (name) => `Tout ce que contient ${name}, et :`,
  },

  passPage: {
    title: 'Formule de l’événement',
    paid: (name) => `Paiement reçu. Cet événement a la formule ${name}.`,
    confirmed: 'Nous vous avons envoyé la confirmation par e-mail.',
    confirmationFollows: 'La confirmation suit par e-mail.',
    waiting: 'Votre paiement est en cours de confirmation. Cette page se met à jour dès qu’il est validé, et vous pouvez la quitter sans risque.',
    endingTitle: 'Vous avez renoncé à cette formule.',
    ending: { before: 'Vous pourrez commander à nouveau une fois votre remboursement réglé. Voir', link: 'Vos commandes', after: '.' },
    readyTitle: 'Votre événement est prêt.',
    ready: (name) => ({ before: `Vous avez choisi la formule ${name}. Payez-la maintenant, ou`, link: 'essayez d’abord l’appareil photo', after: ' et revenez avant le jour J.' }),
    current: { before: 'Cet événement a la formule', link: '', after: '. Un seul paiement couvre tout l’événement, et passer à une formule supérieure ne coûte que la différence.' },
    currentPass: 'Votre formule actuelle',
    included: 'Compris dans votre formule',
    upgradeFor: (price) => `Choisir pour ${price}`,
    orders: { before: 'Vos factures et le bouton pour renoncer à un contrat sont dans', link: 'Vos commandes', after: '.' },
    photosOnly: `Votre événement est en « Disposable Mode », qui ne prend que des photos. Les vidéos, et les messages vocaux avec la formule ${plans.pro.name}, marchent une fois la formule payée et l’option activée, sur la page « Overview ».`,
    testMode: 'Stripe n’a pas de clés sur cette machine : le paiement est simulé et aucun argent ne circule.',
    unavailable: 'Les paiements ne sont pas encore configurés sur ce serveur.',
  },

  orderPage: {
    title: 'Votre commande',
    problems: {
      tick: 'Cochez les deux cases pour commander.',
      changed: 'Nos conditions ont changé depuis que vous avez ouvert cette page. Relisez-les, puis commandez.',
    },
    pass: 'Formule',
    upgradeFrom: (name) => `Vous passez de ${name} à cette formule et ne payez que la différence.`,
    event: 'Événement',
    total: 'Prix total',
    once: 'Une seule fois, pour cet événement. Sans abonnement, et rien ne s’ajoute au moment de payer.',
    runs: 'Début et fin',
    runsText: 'Commence dès que votre paiement est validé. Les photos restent ensuite en ligne jusqu’à 12 mois après l’événement, sauf si vous le supprimez avant.',
    paying: 'Paiement',
    payingText: 'Sur la page suivante, celle de Stripe, notre prestataire de paiement. Vous pourrez encore revenir en arrière.',
    mind: 'Changer d’avis',
    mindText: {
      before: `Vous pouvez vous rétracter dans les ${WITHDRAWAL_DAYS} jours, sans donner de raison. Le bouton prévu pour cela, « ${withdrawHere} », se trouve dans`,
      link: 'Vos commandes',
      after: `. Si aucune photo n’est arrivée depuis votre paiement, nous vous remboursons tout, même après ces ${WITHDRAWAL_DAYS} jours.`,
    },
    soldBy: 'Vendu par',
    closed: 'Nous ne pouvons pas encore accepter de paiements. Réessayez un autre jour.',
    readTerms: 'Lire les conditions générales',
    submit: (price) => `Commander et payer ${price}`,
    opening: 'Ouverture du paiement',
    back: 'Retour aux formules',
  },

  consents: {
    terms: 'J’ai lu et j’accepte les conditions générales, y compris la façon de renoncer à cette commande.',
    start: `Je demande que ma formule commence tout de suite, avant la fin du délai de rétractation de ${WITHDRAWAL_DAYS} jours. Si je me rétracte après l’arrivée de photos, je devrai peut-être payer ce que j’ai utilisé jusque-là. Mon droit de rétractation prend fin une fois le service entièrement fourni.`,
  },

  ordersPage: {
    receivedTitle: 'Nous avons reçu votre rétractation.',
    received: (email) => `Une confirmation est en route vers ${email}.`,
    none: 'Vous n’avez rien commandé. Vos formules apparaissent ici une fois payées, avec leur facture et le bouton pour y renoncer.',
    forEvent: 'Pour',
    deletedEvent: (title) => `${title ?? 'un événement'} (supprimé)`,
    paidOn: (day) => `payée le ${day}`,
    withdrawLabel: (number) => `${withdrawHere} : commande ${number}`,
    invoice: 'Facture',
    withdrawnAndRefunded: (day) => `Rétractation le ${day}, commande remboursée`,
    refunded: 'Remboursée',
    refundComing: (day) => `Rétractation le ${day}. Votre remboursement est en route.`,
    refundBeingWorkedOut: (day) => `Rétractation le ${day}. Nous calculons votre remboursement.`,
    boughtNothing: 'Ce paiement ne correspond à aucune formule : il vous est entièrement remboursé',
    until: (day) => `Vous pouvez vous rétracter au moins jusqu’au ${day}`,
    paid: 'Payée',
    untilFirstPhoto: 'Vous pouvez vous rétracter jusqu’à l’arrivée de la première photo',
    noPhotoEver: 'Vous pouvez encore vous rétracter, car aucune photo n’est jamais arrivée',
  },

  withdrawPage: {
    title: 'Renoncer à cette commande',
    already: 'Vous avez déjà renoncé à cette commande.',
    over: 'Le délai pour renoncer à cette commande est passé.',
    details: 'Vérifiez votre nom et votre adresse e-mail.',
    statement: 'Je renonce à mon contrat pour :',
    order: (title, number, day, price) => ` pour ${title ?? 'un événement'}, commande ${number}, payée le ${day}, ${price}`,
    together: 'Le passage à la formule supérieure repose sur la première commande : les deux prennent donc fin ensemble.',
    nothingPaid: 'Vous n’avez rien payé, il n’y a donc rien à rembourser.',
    allBack: (price) => `Nous vous remboursons tout, soit ${price}, par le moyen de paiement que vous avez utilisé.`,
    fairShare: `Des photos sont arrivées depuis votre paiement : nous pouvons donc garder une part équitable pour ce que vous avez utilisé jusqu’ici. Nous vous écrivons, et vous recevez le reste dans les ${WITHDRAWAL_DAYS} jours, par le moyen de paiement que vous avez utilisé.`,
    eventStays: `L’événement retrouve ensuite ses limites d’avant. Rien n’y est supprimé tout de suite. Si sa durée de mise en ligne est dépassée avec la formule plus petite, nous vous prévenons au moins ${NOTICE_DAYS} jours avant.`,
    name: 'Votre nom',
    email: 'E-mail pour la confirmation',
    emailHint: 'Nous vous envoyons la preuve de votre rétractation, avec la date et l’heure.',
    confirm: 'Confirmer la rétractation',
    sending: 'Envoi en cours',
    back: 'Retour',
  },

  accountPage: {
    title: 'Votre compte',
    signedInAs: (email) => `Vous êtes sur le compte ${email}.`,
    deleteTitle: 'Supprimer votre compte',
    deletes: (events) =>
      `Cela supprime votre compte${events === 0 ? '' : events === 1 ? ' et votre événement, avec toutes ses photos, ses vidéos et ses messages vocaux' : ` et vos ${events} événements, avec toutes leurs photos, leurs vidéos et leurs messages vocaux`}. Les QR codes ne marchent plus, et personne ne peut rien récupérer.`,
    downloadFirst: 'Téléchargez d’abord vos ZIP.',
    canWithdraw: { before: 'Vous pouvez encore renoncer à un contrat et être remboursé. Faites-le d’abord, dans', link: 'Vos commandes', after: '.' },
    books: 'Nous gardons vos anciennes commandes dans notre comptabilité, car la loi fiscale nous le demande.',
    typeEmail: (email) => `Tapez ${email} pour confirmer`,
    confirm: 'Supprimer mon compte',
    deleting: 'Suppression en cours',
    wrong: 'Ce n’est pas votre adresse e-mail. Rien n’a été supprimé.',
    done: 'Votre compte est supprimé.',
  },

  invoiceProblems: {
    signIn: 'Connectez-vous pour voir votre facture.',
    unknown: 'Cette commande n’existe pas.',
    notYet: 'Cette commande n’a pas encore de facture. Réessayez dans quelques minutes.',
  },

  privacyPage: {
    title: 'Confidentialité',
    description: `Ce que ${BRAND.name} conserve, qui le voit, et comment le faire supprimer.`,
    intro: 'Les photos de votre fête appartiennent aux personnes qui y étaient. Nous les stockons, nous les montrons aux personnes que les hôtes ont invitées, et nous n’en faisons rien d’autre.',
  },

  termsPage: {
    title: 'Conditions générales',
    description: `Le contrat entre vous et ${BRAND.name}.`,
    intro: `Voici les règles de vente et d’utilisation de ${BRAND.name}. Elles sont courtes, et c’est voulu. En créant un événement ou en envoyant une photo, vous les acceptez.`,
    lastChanged: (day) => `Dernière modification le ${day}.`,
    emailTitle: (version) => `Conditions générales de ${BRAND.name}, version ${version}`,
  },

  stripe: {
    product: (tier) => `${pass(tier)}, ${BRAND.name}`,
    forEvent: (title) => `Pour ${quoted(title)}`,
    upgrade: (from, title) => `Pour ${quoted(title)}, qui avait la formule ${plans[from].name}`,
    invoice: (number) => `Commande ${number}`,
  },

  emails: {
    product: (tier) => `formule ${plans[tier].name} de ${BRAND.name}`,
    event: (title) => quoted(title ?? 'votre événement'),
    ordersPage: 'la page « Vos commandes »',
    questions: `Une question ? Écrivez à ${BRAND.supportEmail}.`,
    from: 'De la part de :',

    confirmed: {
      subject: (number, product) => `Votre commande ${number} : ${product}`,
      thanks: (event, name) => `Merci. Votre paiement est validé, et ${event} a désormais la formule ${name}. Conservez cet e-mail : c’est votre contrat.`,
      order: (number) => `Commande : ${number}`,
      date: (moment) => `Date : ${moment}`,
      pass: (product, from) => `Produit : ${product}${from ? ` (à la place de ${from})` : ''}`,
      event: (event) => `Événement : ${event}`,
      paid: (price, taxNote) => `Payé : ${price}, en une seule fois${taxNote ? `. ${taxNote}` : ''}`,
      runs: 'Durée : dès maintenant et jusqu’à 12 mois après l’événement, ou jusqu’à ce que vous le supprimiez',
      ordered: 'Ce que vous avez commandé :',
      soldBy: 'Vendu par :',
      agreed: (moment) => `Le ${moment}, vous avez accepté ceci :`,
      mind: (day, page) =>
        `Si vous changez d’avis : vous pouvez vous rétracter au moins jusqu’au ${day}, sans donner de raison. Ouvrez ${page} et appuyez sur « ${withdrawHere} », ou écrivez à ${BRAND.supportEmail}. Les conditions ci-dessous disent ce qui vous est remboursé, et contiennent un formulaire que vous pouvez utiliser.`,
    },

    boughtNothing: {
      subject: (number) => `Votre paiement ${number} vous est remboursé`,
      what: (price, product, event) =>
        `Nous avons reçu ${price} de votre part pour la ${product}, pour ${event}. Mais entre-temps, l’événement avait été supprimé ou avait déjà cette formule : votre paiement ne correspond donc à aucun achat.`,
      back: (page) =>
        `Nous vous remboursons tout dans les ${WITHDRAWAL_DAYS} jours, par le moyen de paiement que vous avez utilisé. Si vous préférez ne pas nous attendre, ouvrez ${page} et appuyez sur « ${withdrawHere} » : le remboursement part alors tout de suite.`,
    },

    withdrawal: {
      subject: (number) => `Nous avons reçu votre rétractation pour la commande ${number}`,
      received: (moment) => `Nous avons reçu votre rétractation le ${moment}. Voici ce que vous nous avez envoyé :`,
      statement: (name) => `Moi, ${name}, je renonce à mon contrat avec ${BRAND.legalName} pour :`,
      order: (product, event, number, day, price) => `${product} pour ${event}, commande ${number}, ${day ? `passée le ${day}, ` : ''}${price}`,
      nothingPaid: 'Vous n’avez rien payé, il n’y a donc rien à rembourser.',
      allBack: (price) => `Nous vous remboursons tout : ${price}, par le moyen de paiement que vous avez utilisé. Les banques mettent en général 5 à 10 jours à l’afficher.`,
      fairShare: `Des photos sont arrivées depuis votre paiement : nous calculons donc la part de ce que vous avez utilisé jusqu’ici. Nous vous écrivons, et vous recevez le reste dans les ${WITHDRAWAL_DAYS} jours, par le moyen de paiement que vous avez utilisé.`,
      keep: 'Conservez cet e-mail.',
    },

    events: {
      help: `Une question ? Écrivez à ${BRAND.supportEmail}.`,
      created: {
        subject: (title) => `${title} : votre lien invité et vos cartes`,
        intro: (title) => `Votre événement ${quoted(title)} est prêt. Gardez cet e-mail : il contient tout ce qu’il vous faut pour le jour J.`,
        link: (url) => `Lien pour les invités : ${url}`,
        code: (code) => `Code invité : ${code}`,
        signs: (url) => `Cartes à imprimer : ${url}`,
        page: (url) => `La page de votre événement : ${url}`,
        develops: (when) => `Les photos se développent ${when}. Vous recevrez alors un e-mail.`,
        instant: 'Les invités voient les photos au fur et à mesure.',
        pass: (name, guests, photos, day) =>
          `Vous avez la formule ${name} : ${guests === null ? 'invités illimités' : `${guests} invités`} et ${photos === null ? 'photos illimitées' : `${photos} photos`}, en ligne jusqu’au ${day}. Nous vous préviendrons avant cette date.`,
        tryIt: 'Scannez le code avec votre téléphone et prenez quelques photos avant le jour J. Vous pourrez les supprimer ensuite.',
      },
      developed: {
        subject: (title) => `Votre pellicule est prête : ${title}`,
        intro: (title, files) => `Les photos de ${quoted(title)} sont développées. Vos invités ont envoyé ${files === 1 ? '1 fichier' : `${files} fichiers`}, et toutes les personnes qui ont le code peuvent maintenant les voir.`,
        toApprove: (count) => `${count === 1 ? '1 fichier attend' : `${count} fichiers attendent`} votre accord. Les invités ne les voient pas encore.`,
        look: (url) => `Regardez-les, choisissez vos préférées et téléchargez le tout en ZIP ici : ${url}`,
        kept: (day) => `Elles restent en ligne jusqu’au ${day}. Téléchargez le ZIP pour en avoir une copie à vous.`,
      },
      full: {
        subject: (title) => `${title} : la limite est atteinte, des photos attendent`,
        intro: (title, name, reached) => `${quoted(title)} a atteint une limite de la formule ${name} : ${reached}.`,
        guests: (count) => `${count} invités`,
        photos: (count) => `${count} photos`,
        storage: (bytes) => `${go(bytes)} de stockage`,
        waiting: 'Rien n’est perdu. Les nouvelles photos restent sur le téléphone de vos invités, et partent toutes seules dès qu’il y a de la place et que la page est ouverte.',
        upgrade: (url) => `Une formule supérieure libère de la place tout de suite : ${url}`,
        freePlace: (url) => `Vous pouvez aussi libérer une place, en supprimant ce qu’un invité a envoyé ou en bloquant un téléphone qui n’a rien à faire là : ${url}`,
        makeRoom: (url) => `Vous pouvez aussi faire de la place en supprimant ce qui ne vous sert pas. Téléchargez d’abord le ZIP : ${url}`,
      },
      expiring: {
        subject: (title, day) => `${title} : téléchargez vos photos avant le ${day}`,
        intro: (title, day) => `La durée de mise en ligne de ${quoted(title)} prévue par votre formule touche à sa fin. Le ${day}, nous supprimons l’événement, avec toutes ses photos, ses vidéos et ses messages vocaux.`,
        download: (url) => `Téléchargez le tout en ZIP avant cette date : ${url}`,
        upgrade: (name, url) => `Vous voulez le garder en ligne plus longtemps ? Avec la formule ${name}, les photos restent 12 mois après l’événement : ${url}`,
        final: 'Après cette date, personne ne peut récupérer les photos, et nous non plus.',
      },
      account: {
        subject: `Votre compte ${BRAND.name} est supprimé`,
        done: 'Nous avons supprimé votre compte et tous vos événements, avec toutes leurs photos, leurs vidéos et leurs messages vocaux.',
        books: 'Si vous avez acheté une formule, nous gardons la commande et votre adresse e-mail dans notre comptabilité, car la loi fiscale nous le demande.',
        notYou: `Ce n’était pas vous ? Écrivez tout de suite à ${BRAND.supportEmail}.`,
      },
      reported: {
        subject: (title) => `Une photo a été signalée : ${title}`,
        intro: (title) => `Une personne vous demande de regarder un fichier de ${quoted(title)}.`,
        why: (reason) => `Raison : ${reason}`,
        reasons: { me: 'elle y figure et ne le souhaite pas', illegal: 'selon elle, le contenu est illégal ou intime', other: 'autre chose' },
        message: (message) => `Son message : ${message}`,
        hidden: 'Nous l’avons masqué pour vos invités en attendant votre décision.',
        stillThere: 'Vos invités peuvent encore le voir.',
        moreSubject: (title) => `D’autres photos ont été signalées : ${title}`,
        more: (title) => `${quoted(title)} reçoit beaucoup de signalements : nous ne vous écrivons plus pour chacun aujourd’hui.`,
        decide: (url) => `Regardez-le rapidement, puis masquez-le, supprimez-le ou gardez-le : ${url}`,
      },
    },

    signIn: {
      subject: `Connexion à ${BRAND.name}`,
      open: `Ouvrez ce lien pour vous connecter à ${BRAND.name} :`,
      once: 'Il fonctionne une seule fois et expire au bout de 15 minutes.',
      press: 'Appuyez sur le bouton pour vous connecter.',
      button: 'Se connecter',
      notWorking: 'Le bouton ne marche pas ? Collez ceci dans votre navigateur :',
      ignore: 'Si vous n’avez pas demandé à vous connecter, vous pouvez ignorer cet e-mail.',
    },
  },
};
