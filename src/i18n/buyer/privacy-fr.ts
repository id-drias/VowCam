import { NOTICE_DAYS } from '@/lib/retention';
import { PLANS } from '@/lib/plans';
import type { TermsSection } from '@/lib/terms';
import { fr } from './fr';

const { plans } = fr;

/** Says the same as privacy-en.ts, block by block. Change both together, and PRIVACY_UPDATED in privacy.ts. */
export const privacyFr = (): TermsSection[] => [
  {
    heading: 'Si vous êtes invité',
    body: [
      'Vous n’avez pas besoin de compte, et nous ne savons pas qui vous êtes, sauf si vous écrivez un nom. Nous conservons :',
      [
        'Les photos, les vidéos et les messages vocaux que vous envoyez, et le moment où chacun a été pris.',
        'Le nom que vous avez écrit, si vous en avez écrit un. Il est affiché avec vos photos.',
        'Un identifiant aléatoire dans un cookie, pour que votre téléphone garde le compte de ses photos. Il ne sert que pour cet événement.',
      ],
      'Les téléphones inscrivent souvent le lieu exact dans une photo. Nous l’effaçons avant que le fichier quitte votre téléphone, dans les photos JPEG, HEIC, AVIF et WebP et dans les vidéos MP4 et MOV.',
      'Les photos qui attendent encore du réseau sont enregistrées dans le stockage de votre navigateur, sur votre téléphone. Elles en sont effacées une fois envoyées.',
      'Pour empêcher les abus, comme deviner les codes, envoyer des e-mails de connexion en masse ou faire de faux signalements, nous comptons les demandes par adresse internet. L’adresse est brouillée avant d’être enregistrée, et le compteur est effacé dans les deux jours.',
    ],
  },
  {
    heading: 'Si vous êtes hôte',
    body: [
      'Nous conservons votre adresse e-mail, votre nom si vous vous connectez avec Google, la langue que vous avez choisie, vos événements avec leurs réglages, et vos paiements.',
      'Avec chaque commande, nous gardons votre adresse e-mail, le pays de votre adresse de facturation, la version des conditions que vous avez acceptée et la date de votre accord. Si vous vous rétractez, nous gardons le nom et l’adresse e-mail que vous nous donnez à cette occasion.',
      'Les données de votre carte et votre adresse de facturation vont directement à Stripe, notre prestataire de paiement, qui établit aussi votre facture. Nous ne voyons jamais votre numéro de carte. Tant que vous êtes connecté, nous gardons le type de votre navigateur et votre adresse IP avec votre session, pour protéger votre compte.',
    ],
  },
  {
    heading: 'Qui peut voir les photos',
    body: [
      'Les hôtes, et toute personne qui a le QR code de l’événement ou le code imprimé à côté. Si les photos se développent plus tard, les invités n’en voient aucune avant cette heure, pas même les leurs.',
      'Les pages des événements ne figurent pas dans les moteurs de recherche. Nous n’utilisons pas les photos pour la publicité, nous ne les vendons pas, nous n’y appliquons aucune reconnaissance faciale, et elles ne servent à entraîner aucun système. Nous ne regardons nous-mêmes une photo que si quelqu’un nous la signale ou nous demande de l’aide à son sujet.',
    ],
  },
  {
    heading: 'Faire retirer une photo',
    body: [
      'Ouvrez la photo dans la galerie et appuyez sur « Signaler ». Les hôtes sont prévenus, mais ne savent pas qui a fait la demande. Si vous indiquez qu’elle est illégale ou intime, nous sommes prévenus aussi, et la photo est masquée jusqu’à ce que quelqu’un l’ait regardée. Vous pouvez laisser une adresse e-mail si vous voulez une réponse. Nous ne l’utilisons pour rien d’autre.',
      'Vous pouvez aussi demander aux hôtes : ils peuvent supprimer n’importe quelle photo immédiatement, avec son original. Si rien de cela n’aide, écrivez à {support} avec le nom de l’événement et une description de la photo.',
    ],
  },
  {
    heading: 'Combien de temps nous gardons les données',
    body: [
      [
        `Les événements et leurs photos : jusqu’à ce que les hôtes les suppriment, et au plus tard ${PLANS.free.keptDays} jours après l’événement avec ${plans.free.name}, ou 12 mois avec ${plans.standard.name} et ${plans.pro.name}. Cette durée commence plus tard si l’événement a été créé, ou si ses photos se développent, après ce jour. Les hôtes reçoivent un e-mail au moins ${NOTICE_DAYS} jours avant.`,
        'Les fichiers supprimés : ils disparaissent de l’album immédiatement, et de notre stockage dans les deux jours.',
        'Les envois jamais terminés : deux jours.',
        'Votre compte : jusqu’à ce que vous le supprimiez, dans « Votre compte ». Vos événements partent avec lui.',
        'Les sessions des hôtes : 30 jours sans visite.',
        'Les signalements de photos : un an.',
        'Les traces des paiements : chez Stripe et dans notre comptabilité, aussi longtemps que la loi fiscale l’exige.',
      ],
    ],
  },
  {
    heading: 'Vos droits',
    body: [
      'Vous pouvez nous demander une copie des données que nous avons sur vous, ou nous demander de les corriger, de les supprimer, d’en limiter l’utilisation ou de les transmettre à quelqu’un d’autre. Vous pouvez aussi vous opposer à leur utilisation. Écrivez à {support}.',
      'Nous traitons les photos et les comptes parce que c’est nécessaire pour faire fonctionner l’événement que vous utilisez ou organisez. Nous gardons les traces des paiements parce que la loi nous y oblige. Nous comptons les demandes, gardons les informations de session et traitons les signalements parce que nous avons un intérêt légitime à protéger le service.',
      'Si vous pensez que nous traitons mal vos données, vous pouvez déposer une plainte auprès de l’autorité de protection des données de votre pays. En France, c’est la CNIL, www.cnil.fr.',
    ],
  },
  {
    heading: 'Cookies',
    body: [
      'Seulement ceux dont le site a besoin : un qui garde les hôtes connectés, un par événement qui reconnaît le téléphone d’un invité, et un pour la langue choisie par un invité ou un acheteur. Il n’y a aucun cookie publicitaire ou de suivi, c’est pourquoi vous n’avez pas vu de bandeau.',
    ],
  },
  {
    heading: 'Les entreprises qui nous aident',
    body: [
      'Nous faisons appel à un hébergeur, à un fournisseur de stockage pour les photos, à un service d’e-mail, et à Stripe pour les paiements. Ils traitent des données pour nous et seulement pour cette tâche. Écrivez à {support} pour obtenir la liste actuelle, et savoir où ils conservent les données.',
    ],
  },
];
