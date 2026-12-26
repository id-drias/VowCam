import { BRAND } from '@/lib/brand';
import { WITHDRAWAL_DAYS } from '@/lib/orders';
import { formatPrice, gigabytes, PLANS } from '@/lib/plans';
import { NOTICE_DAYS } from '@/lib/retention';
import { sellerLines, type TermsSection } from '@/lib/terms';
import { fr } from './fr';

const { free, standard, pro } = PLANS;
const { plans, withdrawHere, yourOrders } = fr;
const go = (bytes: number) => gigabytes(bytes, ' Go');
const euros = (cents: number) => formatPrice(cents, 'fr-FR');

/** Says the same as terms-en.ts, section by section. Change both together. */
export const termsFr = (): TermsSection[] => [
  { heading: 'Qui nous sommes', body: [`${BRAND.name} est exploité par :`, sellerLines()] },
  {
    heading: 'Ce que vous obtenez',
    body: [
      'Les hôtes obtiennent une page pour leur événement, un appareil photo pour leurs invités, une galerie partagée et le téléchargement de tous leurs fichiers. Tout fonctionne dans un navigateur récent, sur téléphone ou sur ordinateur, sans rien installer. Ce qui est compris dépend de la formule, selon le tableau des prix en vigueur le jour de votre achat.',
      `« Photos illimitées » veut dire que nous ne les comptons pas. Chaque événement a un espace de stockage : ${go(free.maxStorageBytes)} avec ${plans.free.name}, ${go(standard.maxStorageBytes)} avec ${plans.standard.name} et ${go(pro.maxStorageBytes)} avec ${plans.pro.name}. Un même invité peut en utiliser jusqu’à ${go(free.maxGuestBytes)}, ${go(standard.maxGuestBytes)} et ${go(pro.maxGuestBytes)} respectivement.`,
      `Les photos restent en ligne pendant une durée limitée après l’événement : ${free.keptDays} jours avec ${plans.free.name}, et 12 mois avec ${plans.standard.name} et ${plans.pro.name}. Cette durée commence le jour de l’événement, ou plus tard si vous avez créé l’événement ou si ses photos se développent après cette date. Ensuite, nous supprimons l’événement et tout ce qu’il contient. Nous prévenons les hôtes par e-mail au moins ${NOTICE_DAYS} jours avant, pour leur laisser le temps de télécharger le ZIP.`,
      'La loi garantit qu’un service numérique est conforme à ce qui a été promis aussi longtemps qu’il est fourni. Si le nôtre ne l’est pas, dites-le-nous : nous le mettons en conformité, ou vous pouvez obtenir une réduction du prix ou mettre fin au contrat.',
    ],
  },
  {
    heading: 'Vos photos restent à vous',
    body: [
      'La personne qui prend une photo en garde les droits. Vous nous autorisez à la stocker, à en faire des copies plus petites, à lui appliquer le rendu argentique choisi par les hôtes et à la montrer aux personnes que les hôtes ont invitées. Cette autorisation prend fin quand la photo est supprimée.',
    ],
  },
  {
    heading: 'Ce dont les hôtes sont responsables',
    body: [
      [
        'Prévenir les invités que des photos sont recueillies, et respecter les personnes qui ne veulent pas y figurer.',
        'Choisir à qui ils donnent le code. Toute personne qui l’a peut ouvrir l’événement.',
        'Retirer les photos qui n’ont rien à faire là. Vous pouvez masquer, supprimer et bloquer à tout moment.',
        'Télécharger ce qu’ils veulent garder. Ne comptez pas sur nous comme seule copie.',
      ],
    ],
  },
  {
    heading: 'Ce que personne ne peut envoyer',
    body: [
      'Tout contenu illégal, tout contenu sexuel impliquant des mineurs, les images intimes de personnes qui n’ont pas donné leur accord, les menaces, ou les fichiers destinés à endommager un appareil. Nous retirons ces contenus, pouvons fermer l’événement et les signalons lorsque la loi nous le demande.',
      'Toute personne qui voit une photo peut la signaler avec le bouton placé dessous. Les hôtes sont prévenus et décident. Si le signalement concerne un contenu illégal ou intime, nous sommes prévenus aussi, et la photo est masquée jusqu’à ce que quelqu’un l’ait regardée. Les personnes qui laissent une adresse e-mail sont informées de la décision, et peuvent écrire à {support} si elles ne sont pas d’accord.',
    ],
  },
  {
    heading: 'Commander et payer',
    body: [
      `Une formule coûte ${euros(standard.priceCents)} ou ${euros(pro.priceCents)}, une seule fois par événement. C’est le prix total : rien ne s’ajoute au moment de payer, et il n’y a pas d’abonnement. Si vous passez à une formule supérieure, vous payez la différence.`,
      `Vous voyez d’abord tout sur notre page de commande, et pouvez encore revenir en arrière. Vous payez ensuite sur la page de Stripe, notre prestataire de paiement. Le contrat est conclu quand votre paiement est validé, et nous le confirmons par e-mail. Nous conservons votre commande, et vous la retrouvez dans « ${yourOrders} ».`,
      'Vous pouvez commander en français ou en anglais. Le contrat est dans la langue de votre commande.',
    ],
  },
  {
    heading: 'Changer d’avis',
    body: [
      `Si vous êtes un consommateur, vous pouvez vous rétracter d’une commande dans les ${WITHDRAWAL_DAYS} jours après l’avoir passée, sans donner de raison. Appuyez sur « ${withdrawHere} » dans « ${yourOrders} », ou dites-le-nous clairement par le moyen de votre choix, par exemple par e-mail à {support}. Il suffit de le faire avant la fin des ${WITHDRAWAL_DAYS} jours.`,
      'Quand vous commandez, vous nous demandez de faire commencer votre formule tout de suite. Si aucune photo n’est arrivée entre votre paiement et votre rétractation, nous vous remboursons tout. Si des photos sont arrivées, nous pouvons garder une part équitable du prix pour ce que nous avons fourni jusque-là. Le droit de rétractation prend fin une fois le service entièrement fourni.',
      'Nous allons aussi plus loin que la loi : tant qu’aucune photo n’est arrivée depuis votre paiement, vous pouvez récupérer la totalité de votre argent même une fois ces jours passés.',
      `Nous vous remboursons dans les ${WITHDRAWAL_DAYS} jours qui suivent votre rétractation, par le moyen de paiement que vous avez utilisé, sans frais pour vous. L’événement retrouve ensuite ses limites d’avant.`,
      'Vous pouvez utiliser ce formulaire, mais ce n’est pas obligatoire :',
      [
        `À l’attention de ${BRAND.legalName}, {support} :`,
        'Je vous notifie par la présente ma rétractation du contrat portant sur la prestation de services ci-dessous : (formule et événement)',
        'Commandé le : (date), numéro de commande : (numéro)',
        'Nom et adresse du consommateur : (les vôtres)',
        'Date, et signature si le formulaire est sur papier',
      ],
    ],
  },
  {
    heading: 'En cas de problème',
    body: [
      'Nous faisons tout pour que les événements se passent bien, mais nous ne pouvons pas promettre que le service ne tombe jamais en panne, et le réseau du lieu ne dépend pas de nous. Si nous sommes en faute, nous vous remboursons dans la limite de la somme que vous avez payée pour l’événement, sauf si la loi vous accorde davantage.',
      'Si quelque chose ne va pas, écrivez d’abord à {support}.',
      ...(BRAND.mediator ? [`Si nous n’arrivons pas à nous mettre d’accord, les consommateurs peuvent saisir gratuitement ce médiateur indépendant : ${BRAND.mediator}`] : []),
    ],
  },
  {
    heading: 'Mettre fin au service',
    body: [
      'Vous pouvez supprimer un événement quand vous voulez. Nous pouvons fermer les événements qui ne respectent pas ces règles. Si nous arrêtons un jour le service, nous prévenons les hôtes par e-mail au moins 60 jours avant, pour leur laisser le temps de tout télécharger.',
      'Les droits que vous donne le droit de la consommation restent les mêmes, quoi que disent ces conditions.',
    ],
  },
];
