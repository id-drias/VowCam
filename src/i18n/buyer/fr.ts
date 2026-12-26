import { BRAND } from '@/lib/brand';
import { formatDay, formatMoment, WITHDRAWAL_DAYS } from '@/lib/orders';
import { formatPrice, gigabytes, PLANS, type Tier } from '@/lib/plans';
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
    ],
  },
  standard: {
    name: 'Signature',
    summary: 'Pour la plupart des mariages. Un paiement, un événement.',
    features: [
      `${standard.maxGuests} invités`,
      `Photos illimitées, dans ${go(standard.maxStorageBytes)} de stockage`,
      `Vidéos jusqu’à ${standard.maxVideoSeconds} secondes`,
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

  footer: { label: 'Pied de page', withdraw: 'Renoncer à un contrat', terms: 'Conditions générales', privacy: 'Confidentialité (en anglais)' },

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
    runsText: 'Commence dès que votre paiement est validé, et dure jusqu’à ce que vous supprimiez l’événement.',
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
    eventStays: 'L’événement retrouve ensuite ses limites d’avant. Rien n’y est supprimé.',
    name: 'Votre nom',
    email: 'E-mail pour la confirmation',
    emailHint: 'Nous vous envoyons la preuve de votre rétractation, avec la date et l’heure.',
    confirm: 'Confirmer la rétractation',
    sending: 'Envoi en cours',
    back: 'Retour',
  },

  invoiceProblems: {
    signIn: 'Connectez-vous pour voir votre facture.',
    unknown: 'Cette commande n’existe pas.',
    notYet: 'Cette commande n’a pas encore de facture. Réessayez dans quelques minutes.',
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
      runs: 'Durée : dès maintenant, jusqu’à ce que vous supprimiez l’événement',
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
