/**
 * The product name lives here and nowhere else, so a rename is a one-line change.
 * Check trademarks before launch: "SnapVault" is a registered NetApp mark for backup software.
 */
export const BRAND = {
  name: 'SnapVault',
  tagline: 'The disposable camera for your wedding',
  description:
    'Guests scan a QR code, get a disposable camera in their browser, and every photo develops into one shared gallery.',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'hello@example.com',
  /** False while the address above is only a placeholder. */
  hasSupportEmail: Boolean(process.env.NEXT_PUBLIC_SUPPORT_EMAIL),
  /** Who runs the service, as the privacy policy and the terms have to say. */
  legalName: process.env.NEXT_PUBLIC_LEGAL_NAME || 'SnapVault',
  legalAddress: process.env.NEXT_PUBLIC_LEGAL_ADDRESS || null,
} as const;
