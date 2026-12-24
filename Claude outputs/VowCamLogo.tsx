import type { SVGProps } from 'react';

/**
 * The VowCam logo.
 *
 *   <VowCamLogo />                            camera and name on cream
 *   <VowCamLogo variant="icon" size={32} />   the square mark, for favicons and QR code centres
 *   <VowCamLogo variant="mono" size={48} />   one colour and no background, for black-and-white table cards
 *
 * `size` is the height in pixels. Leave it out to size the logo with CSS, for example className="h-10 w-auto".
 * Everything is plain outlines: no font to load, and no ids, masks or gradients that clash when a page shows it twice.
 */

const INK = '#223632'; // deep slate green
const CORAL = '#E67E5E'; // terracotta coral
const GOLD = '#D4AF37'; // champagne gold
const CREAM = '#FAF9F5'; // soft cream

type Box = readonly [x: number, y: number, width: number, height: number];

interface Mark {
  /** The square that the icon variant shows. */
  square: Box;
  camera: string;
  /** Width of the camera's line. */
  line: number;
  /** Two bands, each over the other once. The gaps are cut out, so any background shows through them. */
  rings: string;
  heart: string;
  flash?: string;
}

/** The body is 3:2, like a frame of 35 mm film, and each ring passes through the centre of the other. */
const FINE: Mark = {
  square: [4.5, 0, 72, 72],
  camera:
    'M22 23h5.18a2.6 2.6 0 0 0 2.39-1.58l1.95-4.59A3 3 0 0 1 34.28 15h12.44a3 3 0 0 1 2.76 1.83l1.95 4.59A2.6 2.6 ' +
    '0 0 0 53.82 23H59a7 7 0 0 1 7 7v20a7 7 0 0 1-7 7H22a7 7 0 0 1-7-7V30a7 7 0 0 1 7-7z',
  line: 2,
  rings:
    'M43.65 31.47a12.15 12.15 0 1 1-4.3-2.81 13 13 0 0 0-2.3 1.71 9.85 9.85 0 1 0 4.3 2.1 9 9 0 0 1 2.3-1m-6.3 ' +
    '17.06a12.15 12.15 0 1 1 4.3 2.81 13 13 0 0 0 2.3-1.71 9.85 9.85 0 1 0-4.3-2.1 9 9 0 0 1-2.3 1',
  heart: 
    'M24.7 20.52q-.39-.01-.66-.3c-1.91-1.69-3.24-2.92-3.24-4.63 0-1.22.9-2.09 2.01-2.09.76 0 1.47.37 1.89 ' +
    '1.05.42-.68 1.13-1.05 1.89-1.05 1.11 0 2.01.87 2.01 2.09 0 1.7-1.33 2.94-3.24 4.63-.2.18-.39.3-.66.3',
  flash: 'M59 26.1q.37 3.53 3.1 3.9-2.73.37-3.1 3.9-.37-3.53-3.1-3.9 2.73-.37 3.1-3.9',
};

/** For 32 px and below: twice the line, on whole pixels at 16 and 32 px, and no flash, which would only blur. */
const SMALL: Mark = {
  square: [0, 0, 64, 64],
  camera:
    'M14 18h5.19a2 2 0 0 0 1.83-1.2l2.19-5a3 3 0 0 1 2.75-1.8h12.08a3 3 0 0 1 2.75 1.8l2.19 5a2 2 0 0 0 1.83 ' +
    '1.2H50a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H14a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8z',
  line: 4,
  rings:
    'M36.31 29.1a12.4 12.4 0 1 1-5.95-4.71 14 14 0 0 0-3.33 3.07 8.6 8.6 0 1 0 5.95 3.52 7 7 0 0 1 ' +
    '3.33-1.88m-8.62 13.8a12.4 12.4 0 1 1 5.95 4.71 14 14 0 0 0 3.33-3.07 8.6 8.6 0 1 0-5.95-3.52 7 7 0 0 1-3.33 ' +
    '1.88',
  heart: 
    'M13.6 14.54c-.44 0-.76-.19-1.07-.48C9.44 11.33 7.3 9.34 7.3 6.58c0-1.97 1.45-3.38 3.25-3.38 1.22 0 2.37.6 ' +
    '3.05 1.7.68-1.1 1.83-1.7 3.05-1.7 1.8 0 3.25 1.41 3.25 3.38 0 2.76-2.14 4.75-5.23 7.48-.31.3-.63.48-1.07.48',
};

/** "VowCam" in Forum (SIL Open Font License), spaced by hand. The capitals are exactly as tall as the rings. */
const NAME =
  'M82.28 29.14q-.01.22.11.55l6.47 17.45 6.48-17.63c.05-.1.11-.35.11-.45 0-.58-.59-.84-1-.84v-.37h4.02v.37c-.74 ' +
  '0-1.39.35-1.72 1.29l-8.44 23.08-8.62-22.97c-.3-.74-.86-1.35-1.69-1.4v-.37h5.22v.37c-.44 0-.94.33-.94.92m23.27 ' +
  '23.27c-4.92 0-8.03-3.37-8.03-7.88 0-4.81 3.54-8.1 8.25-8.1s8.03 3.21 8.03 7.73c0 4.22-2.86 8.25-8.25 ' +
  '8.25m-.22-14.77c-2.66.15-4.38 1.88-5.06 4.16-1.33 4.28 1.23 9.39 5.64 9.39 3.64 0 5.56-3.45 5.56-6.59 ' +
  '0-3.24-2.03-6.96-6.14-6.96m35.76-.59c-.87 0-1.25.5-1.65 1.48l-5.56 13.91-4.76-11.63-4.71 ' +
  '11.6-5.44-13.48c-.35-.83-.83-1.88-1.66-1.88v-.36h5.04v.36c-.33 0-1.03.3-1.03 1.04 0 .09.09.49.18.73l3.62 8.91 ' +
  '4.63-11.45 4.69 11.45 3.63-9.06q.19-.54.19-.77c0-.39-.23-.8-.81-.85v-.36h3.64zm17.4-8.24c-7.27 0-10.68 ' +
  '5.79-10.68 10.9 0 5.79 4.78 11.48 10.97 11.48 1.78 0 5.08-.6 6.16-3.94h.36v4.09c-.74 ' +
  '0-1.52.23-2.5.48-1.29.34-2.86.7-4.56.7-8.55 0-12.93-6.4-12.93-12.48s4.3-12.56 13.32-12.56c2.21 0 3.81.71 ' +
  '4.95.94q.46.09.91.09v4.09h-.37c-.59-3.04-3.37-3.79-5.63-3.79m20.79 23.34v-1.88l-.19.19c-1.22 1.22-2.75 ' +
  '1.95-5.01 1.95-3.42 0-4.86-1.77-4.86-3.83 0-3.34 3.67-4.87 10.06-6.44-.2-3.83-3.14-4.53-4.6-4.53-2.56 0-3.84 ' +
  '1.78-4.43 3.05h-.32v-2.69c.39-.04.69-.28 1.18-.47.73-.3 1.89-1.07 4.2-1.07 5.39 0 6.32 2.99 6.32 6.04v7.29c0 ' +
  '.98.49 2.02 1.23 2.02v.37zm0-3.5v-5.26l-.37.07c-1.17.3-3.04.76-4.57 1.55-1.52.78-2.76 1.85-2.76 3.27 0 1.57 ' +
  '1.41 2.73 3.47 2.73 1.61 0 2.79-.79 3.83-1.92zm31.16 1.11c0 .78.35 2.02 1.13 2.02v.37h-4.79v-.37c.79 0 ' +
  '1.22-1.24 1.22-2.02V41.8c0-2.25-1.35-4.23-3.72-4.23-2.65 0-3.78 2.87-3.78 4.05v8.14c0 .78.38 2.02 1.18 ' +
  '2.02v.37h-4.75v-.37c.68 0 1.18-1.24 1.18-2.02v-8.18c0-2.35-1.89-4.01-3.77-4.01-2.54 0-3.78 2.15-3.78 ' +
  '3.72v8.47c0 .78.38 2.02 1.18 2.02v.37h-4.75v-.37c.67 0 1.17-1.24 ' +
  '1.17-2.02v-9.83c0-.79-.08-2.14-1.25-2.14v-.33l3.65-1.22v1.88c.72-.83 1.97-1.8 4.08-1.8 2.74 0 4.25 1.77 5.05 ' +
  '3.24.78-1.47 2.05-3.24 4.89-3.24 5.49 0 5.86 4.49 5.86 6.55z';

const FULL: Box = [0, 0, 226, 72];

export interface VowCamLogoProps extends Omit<SVGProps<SVGSVGElement>, 'children' | 'viewBox'> {
  variant?: 'full' | 'icon' | 'mono';
  /** Height in pixels. */
  size?: number;
  /** Colour behind `full` and `icon`. Pass "none" for a transparent logo. */
  background?: string;
  /** What screen readers say. Pass "" when the name is already written beside the logo. */
  label?: string;
}

export function VowCamLogo({ variant = 'full', size, background = CREAM, label = 'VowCam', ...props }: VowCamLogoProps) {
  const icon = variant === 'icon';
  const mono = variant === 'mono';
  const mark = icon && size !== undefined && size <= 32 ? SMALL : FINE;
  const [x, y, width, height] = icon ? mark.square : FULL;
  const gold = mono ? INK : GOLD;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${x} ${y} ${width} ${height}`}
      width={size === undefined ? undefined : (size * width) / height}
      height={size}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      {...props}
    >
      {!mono && background !== 'none' && (
        <rect x={x} y={y} width={width} height={height} rx={icon ? height * 0.22 : 0} fill={background} />
      )}
      <path d={mark.camera} fill="none" stroke={INK} strokeWidth={mark.line} />
      <path d={mark.rings} fill={gold} />
      <path d={mark.heart} fill={mono ? INK : CORAL} />
      {mark.flash && <path d={mark.flash} fill={gold} />}
      {!icon && <path d={NAME} fill={INK} />}
    </svg>
  );
}

export default VowCamLogo;
