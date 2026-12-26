import { NOTICE_DAYS } from '@/lib/retention';
import { PLANS } from '@/lib/plans';
import type { TermsSection } from '@/lib/terms';

const { free, standard, pro } = PLANS;

/** Says the same as privacy-fr.ts, block by block. Change both together, and PRIVACY_UPDATED in privacy.ts. */
export const privacyEn = (): TermsSection[] => [
  {
    heading: 'If you are a guest',
    body: [
      'You do not need an account, and we do not know who you are unless you type a name. We store:',
      [
        'The photos, clips and voice notes you send, and when each was taken.',
        'The name you typed, if you typed one. It is shown with your photos.',
        'A random ID in a cookie, so your phone keeps its shot count. It works for that one event only.',
      ],
      'Phones often write the exact location into a photo. We blank it before the file leaves your phone, in JPEG, HEIC, AVIF and WebP photos and in MP4 and MOV clips.',
      'Photos that are still waiting for signal sit in your browser’s storage on your phone. They are removed there once they have been sent.',
      'To stop misuse, such as guessing codes, mass sign-in emails or false reports, we count requests per internet address. The address is scrambled before it is stored, and the count is deleted within two days.',
    ],
  },
  {
    heading: 'If you are a host',
    body: [
      'We store your email address, your name if you sign in with Google, the language you chose, your events with their settings, and your payments.',
      'With each order we keep your email address, the country of your billing address, which version of the terms you accepted, and when. If you withdraw, we keep the name and email address you give us for it.',
      'Card details and your billing address go straight to Stripe, our payment provider, which also makes your invoice. We never see your card number. While you are signed in we keep your browser type and IP address with your session, to protect your account.',
    ],
  },
  {
    heading: 'Who can see the photos',
    body: [
      'The hosts, and anyone who has the event’s QR code or the code printed next to it. If the photos develop later, guests cannot see any before that time, not even their own.',
      'Event pages are kept out of search engines. We do not use photos for advertising, do not sell them, do not run face recognition on them, and do not use them to train anything. We look at a photo ourselves only when somebody reports it to us or asks for our help with it.',
    ],
  },
  {
    heading: 'Getting a photo removed',
    body: [
      'Open the photo in the gallery and press “Report”. The hosts are told, but not who asked. If you say it is illegal or intimate, we are told too, and the photo is hidden until somebody has looked at it. You can leave an email address if you want an answer. We use it for nothing else.',
      'You can also ask the hosts: they can delete any photo at once, and the original goes with it. If neither helps, write to {support} with the event name and a description of the photo.',
    ],
  },
  {
    heading: 'How long we keep things',
    body: [
      [
        `Events and their photos: until the hosts delete them, and at most ${free.keptDays} days after the event with ${free.name}, or 12 months with ${standard.name} and ${pro.name}. The time starts later if the event was made, or its photos develop, after that day. Hosts get an email at least ${NOTICE_DAYS} days before.`,
        'Deleted files: gone from the album at once, and from our storage within two days.',
        'Uploads that never finished: two days.',
        'Your account: until you delete it, under “Your account”. Your events go with it.',
        'Sessions of hosts: 30 days without a visit.',
        'Reports about photos: one year.',
        'Records of payments: with Stripe and in our books, as long as tax law requires.',
      ],
    ],
  },
  {
    heading: 'Your rights',
    body: [
      'You can ask us for a copy of what we hold about you, or to correct it, delete it, limit what we do with it or hand it over to somebody else. You can also object to what we do with it. Write to {support}.',
      'We handle photos and accounts because we have to in order to run the event you use or host. We keep payment records because the law makes us. We count requests, keep session details and act on reports because we have a legitimate interest in keeping the service safe.',
      'If you think we handle your data wrongly, you can complain to the data protection authority of your country. In France that is the CNIL, www.cnil.fr.',
    ],
  },
  {
    heading: 'Cookies',
    body: [
      'Only the ones the site needs: one that keeps hosts signed in, one per event that remembers a guest’s phone, and one for the language a guest or a buyer picked. There are no advertising or tracking cookies, which is why you did not see a banner.',
    ],
  },
  {
    heading: 'Companies that help us',
    body: [
      'We use a hosting company, a storage provider for the photos, an email service, and Stripe for payments. They handle data for us and only to do that job. Write to {support} for the current list, and for where they keep the data.',
    ],
  },
];
