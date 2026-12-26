/**
 * The product name in every text of the app.
 * The marketing site has its own copy of the name and the logo. The logo's outlines are in logo.ts.
 */
export const BRAND = {
  name: 'VowCam',
  tagline: 'The disposable camera for your wedding',
  description:
    'Guests scan a QR code, get a disposable camera in their browser, and every photo develops into one shared gallery.',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'hello@example.com',
  /** False while the address above is only a placeholder. */
  hasSupportEmail: Boolean(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
  /** Who runs the service, as the privacy policy and the terms have to say. */
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME || 'VowCam',
  legalAddress: process.env.NEXT_PUBLIC_LEGAL_ADDRESS || null,
  /** Company number, such as "SIREN 123 456 789, RCS Paris". */
  registration: process.env.NEXT_PUBLIC_LEGAL_REGISTRATION || null,
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || null,
  /** Name, address and website of the consumer mediator. French sellers must have one. */
  mediator: process.env.NEXT_PUBLIC_CONSUMER_MEDIATOR || null,
  /** Buyers must be able to see who sells to them and how to reach them. Without it, real money is refused. */
  canSell: Boolean(process.env.NEXT_PUBLIC_LEGAL_NAME && process.env.NEXT_PUBLIC_LEGAL_ADDRESS && process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
} as const;
