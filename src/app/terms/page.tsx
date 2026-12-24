import type { Metadata } from 'next';
import { LegalPage, SupportLink } from '@/components/site/legal';
import { BRAND } from '@/lib/brand';
import { formatPrice, PLANS } from '@/lib/plans';

export const metadata: Metadata = { title: 'Terms', description: `The agreement between you and ${BRAND.name}.` };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms"
      updated="December 17, 2026"
      intro={`These are the rules for using ${BRAND.name}. They are short on purpose. By creating an event or sending a photo, you agree to them.`}
      sections={[
        {
          heading: 'What you get',
          body: (
            <p>
              Hosts get an event page, a camera for their guests, a shared gallery, and their files back as a download. What is included
              depends on the pass, as listed on the price table on the day you buy it.
            </p>
          ),
        },
        {
          heading: 'Your photos stay yours',
          body: (
            <p>
              Whoever takes a photo keeps the rights to it. You allow us to store it, make smaller copies, apply the film look the hosts
              chose, and show it to the people the hosts invited. That permission ends when the photo is deleted.
            </p>
          ),
        },
        {
          heading: 'What hosts are responsible for',
          body: (
            <ul>
              <li>Telling guests that photos are collected, and respecting anyone who does not want to be in them.</li>
              <li>Who gets the code. Anyone who has it can open the event.</li>
              <li>Removing photos that should not be there. You can hide, delete and block at any time.</li>
              <li>Downloading what you want to keep. Please do not treat us as your only copy.</li>
            </ul>
          ),
        },
        {
          heading: 'What nobody may upload',
          body: (
            <p>
              Anything illegal, sexual content involving minors, intimate images of people who did not agree, threats, or files meant to
              harm someone’s device. We remove such content, may close the event, and report it where the law asks us to.
            </p>
          ),
        },
        {
          heading: 'Paying and refunds',
          body: (
            <>
              <p>
                A pass costs {formatPrice(PLANS.standard.priceCents)} or {formatPrice(PLANS.pro.priceCents)}, once per event. There is no subscription. If you upgrade, you pay the
                difference.
              </p>
              <p>
                You can have your money back until the first guest has sent a photo. Write to <SupportLink /> from the email address you
                signed up with. After a refund, the event goes back to the free limits. Rights you have under consumer law stay as they are.
              </p>
            </>
          ),
        },
        {
          heading: 'When something goes wrong',
          body: (
            <p>
              We work hard to keep events running, but we cannot promise the service never fails, and the venue’s signal is out of our
              hands. If we are at fault, we pay back up to what you paid for the event, unless the law gives you more.
            </p>
          ),
        },
        {
          heading: 'Ending it',
          body: (
            <p>
              You can delete an event whenever you like. We may close events that break these rules. If we ever shut the service down, we
              tell hosts by email at least 60 days before, so there is time to download everything.
            </p>
          ),
        },
      ]}
    />
  );
}
