import type { ReactNode } from 'react';
import { Sprockets } from '@/components/brand/film-frames';

const C = { ink: '#223632', blue: '#4b655f', sky: '#b7c7c1', tint: '#dadcd6', white: '#fff', amber: '#d4af37', tomato: '#e67e5e', peony: '#efb9a6', skin: '#c98a5b' };

function OrderFormArt() {
  return (
    <svg viewBox="0 0 400 270" aria-hidden="true">
      <rect width="400" height="270" fill={C.amber} />
      <g transform="rotate(-5 200 135)">
        <rect x="92" y="20" width="216" height="290" fill={C.white} />
        <rect x="92" y="20" width="216" height="36" fill={C.blue} />
        <rect x="110" y="32" width="96" height="12" rx="3" fill={C.white} />
        {[82, 120, 158, 196].map((y, i) => (
          <g key={y}>
            <rect x="112" y={y} width="22" height="22" rx="3" fill={C.white} stroke={C.ink} strokeWidth="4" />
            <rect x="148" y={y + 5} width={[128, 96, 116, 84][i]} height="12" rx="3" fill={C.tint} />
          </g>
        ))}
        <g fill="none" stroke={C.blue} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
          <path d="m115 92 8 10 18-28M115 168l8 10 18-28" />
        </g>
      </g>
      <g transform="rotate(38 300 180)">
        <rect x="290" y="70" width="22" height="130" rx="5" fill={C.ink} />
        <path d="M290 200h22l-11 28Z" fill={C.white} />
        <rect x="290" y="84" width="22" height="12" fill={C.tomato} />
      </g>
    </svg>
  );
}

function SignArt() {
  const cells = ['111010111', '101001101', '111010111', '000110010', '101101101', '010011010', '111001011', '101010100', '111011011'];
  return (
    <svg viewBox="0 0 400 270" aria-hidden="true">
      <rect width="400" height="270" fill={C.peony} />
      <path d="M0 206h400v64H0Z" fill={C.white} />
      <path d="M0 206h400v9H0Z" fill={C.tint} />
      <path d="M142 34h116l14 180H128Z" fill={C.white} />
      <path d="m258 34 22 16 18 152-26 12Z" fill={C.sky} />
      <g fill={C.ink}>
        {cells.flatMap((row, y) => [...row].map((cell, x) => (cell === '1' ? <rect key={`${x}-${y}`} x={160 + x * 9} y={62 + y * 9} width="9" height="9" /> : null)))}
      </g>
      <path d="M156 166h88M168 182h64" stroke={C.blue} strokeWidth="8" strokeLinecap="round" />
      <path d="M62 214v-58q-20-4-20-34V92h52v30q0 30-20 34v58Z" fill={C.white} opacity="0.85" />
      <path d="M44 112h48v10q0 26-24 28-24-2-24-28Z" fill={C.tomato} />
      <circle cx="338" cy="206" r="13" fill={C.amber} />
      <circle cx="360" cy="212" r="10" fill={C.amber} />
    </svg>
  );
}

function PhoneArt() {
  return (
    <svg viewBox="0 0 400 270" aria-hidden="true">
      <rect width="400" height="270" fill={C.sky} />
      <path d="M70 290q10-80 62-112l150 12q40 30 50 100Z" fill={C.tomato} />
      <path d="M118 290V176q0-26 24-26h116q24 0 24 26v114Z" fill={C.skin} />
      <rect x="138" y="14" width="124" height="246" rx="18" fill={C.ink} />
      <rect x="146" y="24" width="108" height="136" rx="6" fill={C.blue} />
      <circle cx="184" cy="84" r="20" fill={C.white} />
      <circle cx="218" cy="92" r="17" fill={C.amber} />
      <path d="M152 160q4-46 34-46t34 46ZM192 160q4-40 28-40t28 40Z" fill={C.ink} />
      <rect x="146" y="166" width="108" height="84" rx="6" fill={C.amber} />
      <circle cx="200" cy="212" r="24" fill={C.white} />
      <circle cx="200" cy="212" r="17" fill={C.tomato} />
      <rect x="154" y="174" width="34" height="15" rx="3" fill={C.white} />
      <path d="M160 181h22" stroke={C.ink} strokeWidth="5" />
      <path d="M262 150q22 2 22 24t-22 24M262 196q20 2 20 20t-20 22" fill={C.skin} />
      <path d="M138 208q-26 4-30 30" stroke={C.skin} strokeWidth="24" strokeLinecap="round" fill="none" />
    </svg>
  );
}

function GalleryArt() {
  const tiles: [number, number, number, number, string][] = [
    [24, 24, 108, 138, C.ink], [24, 174, 108, 78, C.amber], [144, 24, 112, 84, C.tomato],
    [144, 120, 112, 132, C.white], [268, 24, 108, 112, C.peony], [268, 148, 108, 104, C.sky],
  ];
  return (
    <svg viewBox="0 0 400 270" aria-hidden="true">
      <rect width="400" height="270" fill={C.blue} />
      {tiles.map(([x, y, w, h, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx="2" fill={fill} />
      ))}
      <g>
        <circle cx="78" cy="74" r="27" fill={C.sky} />
        <path d="M78 24v22M58 162l20-60 20 60Z" stroke={C.sky} strokeWidth="3" fill={C.peony} />
        <path d="M40 252q8-44 38-44t38 44Z" fill={C.white} />
        <circle cx="78" cy="196" r="14" fill={C.skin} />
        <path d="M166 108V66l16-10 16 10v42M204 108V70l14-8 14 8v38" fill={C.white} />
        <path d="M172 252q0-52 28-52t28 52Z" fill={C.blue} />
        <circle cx="200" cy="178" r="20" fill={C.skin} />
        <path d="M322 136V96M300 136V108M344 136V104" stroke={C.white} strokeWidth="8" />
        <circle cx="322" cy="74" r="22" fill={C.amber} />
        <circle cx="322" cy="198" r="28" fill={C.white} />
        <circle cx="322" cy="198" r="13" fill={C.tomato} />
      </g>
    </svg>
  );
}

const FRAMES: { number: string; title: string; text: string; art: ReactNode }[] = [
  {
    number: '1',
    title: 'Fill in the order form',
    text: 'Names, date, how many shots each guest gets, and when the photos develop.',
    art: <OrderFormArt />,
  },
  {
    number: '2',
    title: 'Put signs on the tables',
    text: 'Print the QR cards we make for you, or add the code to your invitations.',
    art: <SignArt />,
  },
  {
    number: '3',
    title: 'Guests scan and shoot',
    text: 'The camera opens in their browser. No app, no account, nothing to explain to your aunt.',
    art: <PhoneArt />,
  },
  {
    number: '4',
    title: 'Everything develops at once',
    text: 'At the time you picked, every photo from every guest opens in one gallery.',
    art: <GalleryArt />,
  },
];

/** The four steps as four frames on one strip of film, scrolled sideways on a phone. */
export function FilmStrip() {
  return (
    <div className="overflow-x-auto bg-ink text-white [scrollbar-width:thin]" tabIndex={0} role="region" aria-label="How it works, four steps">
      <div className="min-w-max lg:min-w-0">
        <Sprockets hole="var(--color-cream)" />
        <ol className="mx-auto flex max-w-[96rem] gap-4 px-5 sm:px-8 lg:grid lg:grid-cols-4">
          {FRAMES.map((frame) => (
            <li key={frame.number} className="w-72 shrink-0 lg:w-auto">
              <div className="overflow-hidden rounded-print [&>svg]:block [&>svg]:w-full">{frame.art}</div>
              <div className="flex gap-3 pt-4 pb-6">
                <span className="font-display text-3xl leading-none text-amber">{frame.number}</span>
                <div>
                  <h3 className="text-lg leading-tight font-bold">{frame.title}</h3>
                  <p className="mt-1.5 text-base text-tint-2">{frame.text}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
        <Sprockets hole="var(--color-cream)" />
      </div>
    </div>
  );
}
