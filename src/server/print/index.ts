import 'server-only';
import { BRAND } from '@/lib/brand';
import { textOn } from '@/lib/color';
import { displayUrl, guestUrl } from '@/lib/guest-url';
import { PLANS } from '@/lib/plans';
import { MAX_SIGN_STEPS, PAPERS, SIGN_STYLES, type Paper, type SignStyle, type SignText } from '@/lib/signs';
import type { EventRow } from '@/server/db/schema';
import { Sheet } from './sheet';
import { acrylicTemplate } from './templates/acrylic';
import { filmTemplate } from './templates/film';
import type { SignTemplate } from './templates/shared';
import { squareCards, welcomeSign } from './templates/stationery';
import { readsRightToLeft } from './text';
import { tentTemplate } from './templates/tent';

export interface SignRequest extends SignText {
  style: SignStyle;
  paper: Paper;
  background: 'color' | 'white';
}

function templateFor({ style, background }: SignRequest): SignTemplate {
  if (style === 'table' || style === 'place') return squareCards(style, background);
  if (style === 'welcome') return welcomeSign(background);
  if (style === 'tent') return tentTemplate;
  if (style === 'film') return filmTemplate;
  return acrylicTemplate(background);
}

export async function drawSign(event: EventRow, appUrl: string, request: SignRequest): Promise<Sheet> {
  const { width, height } = PAPERS[request.paper];
  const { words } = SIGN_STYLES.find((option) => option.id === request.style)!;
  // Whatever the guests will read decides which way the layout runs; the names only if nothing else is printed.
  const reading = words.filter((word) => word !== 'date').map((word) => request[word]).find(Boolean);
  const sheet = new Sheet(width, height);
  await templateFor(request).draw(sheet, {
    title: request.title || event.title,
    date: request.date,
    invite: request.invite,
    message: request.message,
    steps: request.steps
      .split('\n')
      .map((step) => step.trim())
      .filter(Boolean)
      .slice(0, MAX_SIGN_STEPS),
    qrText: guestUrl(appUrl, event),
    displayUrl: displayUrl(appUrl, event.slug),
    code: event.requireJoinCode ? event.joinCode : null,
    codeLabel: request.codeLabel,
    accent: event.accentColor,
    onAccent: textOn(event.accentColor),
    credit: PLANS[event.tier].removeBranding ? null : `Made with ${BRAND.name}`,
    rightToLeft: readsRightToLeft(reading || request.title || event.title),
  });
  return sheet;
}

/** The bare code for people who design their own stationery. */
export function drawQrOnly(event: EventRow, appUrl: string): Sheet {
  const sheet = new Sheet(100, 100);
  sheet.qr(guestUrl(appUrl, event), 0, 0, 100);
  return sheet;
}
