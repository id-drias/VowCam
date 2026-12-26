import type { Metadata } from 'next';
import { LegalPage, SupportLink } from '@/components/site/legal';
import { BRAND } from '@/lib/brand';

export const metadata: Metadata = { title: 'Privacy', description: `What ${BRAND.name} stores, who sees it, and how to have it removed.` };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      updated="26 December 2026"
      intro="Your party photos belong to the people at the party. We store them, show them to the people the hosts invited, and do nothing else with them."
      sections={[
        {
          heading: 'If you are a guest',
          body: (
            <>
              <p>You do not need an account, and we do not know who you are unless you type a name. We store:</p>
              <ul>
                <li>The photos, clips and voice notes you send, and when each was taken.</li>
                <li>The name you typed, if you typed one. It is shown with your photos.</li>
                <li>A random ID in a cookie, so your phone keeps its shot count. It works for that one event only.</li>
              </ul>
              <p>
                Phones often write the exact location into a photo. We blank it before the file leaves your phone, in JPEG, HEIC, AVIF
                and WebP photos and in MP4 and MOV clips.
              </p>
              <p>
                Photos that are still waiting for signal sit in your browser’s storage on your phone. They are removed there once they
                have been sent.
              </p>
              <p>
                To stop people from guessing codes, we count attempts per internet address for ten minutes. The address is scrambled
                before it is stored.
              </p>
            </>
          ),
        },
        {
          heading: 'If you are a host',
          body: (
            <>
              <p>We store your email address, your name if you sign in with Google, your events with their settings, and your payments.</p>
              <p>
                With each order we keep your email address, the country of your billing address, and when you accepted which terms. If you
                withdraw, we keep the name and email address you give us for it.
              </p>
              <p>
                Card details and your billing address go straight to Stripe, our payment provider, which also makes your invoice. We never see your card number. While you are signed in we keep your
                browser type and IP address with your session, to protect your account.
              </p>
            </>
          ),
        },
        {
          heading: 'Who can see the photos',
          body: (
            <>
              <p>
                The hosts, and anyone who has the event’s QR code or the code printed next to it. If the photos develop later, guests
                cannot see any before that time, not even their own.
              </p>
              <p>
                Event pages are kept out of search engines. We do not use photos for advertising, do not sell them, do not run face
                recognition on them, and do not use them to train anything.
              </p>
            </>
          ),
        },
        {
          heading: 'Getting a photo removed',
          body: (
            <p>
              Ask the hosts first: they can delete any photo at once, and the original goes with it. If you cannot reach them, write to{' '}
              <SupportLink /> with the event name and a description of the photo. You can also ask us for a copy of what we hold about you,
              or to correct or delete it.
            </p>
          ),
        },
        {
          heading: 'How long we keep things',
          body: (
            <ul>
              <li>Events and their photos stay until the hosts delete them. Deleting an event removes every file in it.</li>
              <li>Uploads that never finished are dropped after two days.</li>
              <li>Host sessions end after 30 days without a visit.</li>
              <li>Records of payments stay with Stripe, and in our books, as long as tax law requires.</li>
            </ul>
          ),
        },
        {
          heading: 'Cookies',
          body: (
            <p>
              Only the ones the site needs: one that keeps hosts signed in, one per event that remembers a guest’s phone, and one for
              the language a guest or a buyer picked. There are no advertising or tracking cookies, which is why you did not see a banner.
            </p>
          ),
        },
        {
          heading: 'Companies that help us',
          body: (
            <p>
              We use a hosting company, a storage provider for the photos, an email service for sign-in links and for emails about your orders, and Stripe for payments.
              They handle data for us and only to do that job. Write to <SupportLink /> for the current list.
            </p>
          ),
        },
      ]}
    />
  );
}
