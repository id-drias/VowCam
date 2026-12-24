/**
 * Illustrated party snapshots, drawn in code. They stand in for guest photos on
 * the marketing page and become the demo event's gallery when you seed it.
 */
export interface Scene {
  id: string;
  width: number;
  height: number;
  /** What the picture shows, used as alt text and demo captions. */
  title: string;
  body: string;
}

const C = {
  night: '#0b1640',
  ink: '#13235b',
  blue: '#0f5bd7',
  sky: '#8db8f5',
  tint: '#cfdff8',
  white: '#ffffff',
  amber: '#f0a428',
  tomato: '#d93a24',
  peony: '#ee72a4',
  clover: '#1a7d44',
  leaf: '#5fae62',
  skinA: '#f3c9a5',
  skinB: '#c98a5b',
  skinC: '#8a5a3c',
  skinD: '#5b3826',
} as const;

/** A repeatable pseudo-random sequence, so every render draws the same confetti. */
function sequence(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function confetti(count: number, width: number, top: number, bottom: number, seed: number, colors: string[]): string {
  const next = sequence(seed);
  return Array.from({ length: count }, (_, i) => {
    const x = (next() * width).toFixed(0);
    const y = (top + next() * (bottom - top)).toFixed(0);
    const turn = (next() * 180).toFixed(0);
    return `<rect x="${x}" y="${y}" width="${5 + (i % 3) * 2}" height="${3 + (i % 2) * 3}" fill="${colors[i % colors.length]}" transform="rotate(${turn} ${x} ${y})"/>`;
  }).join('');
}

function spark(cx: number, cy: number, radius: number, rays: number, color: string, width = 2): string {
  return Array.from({ length: rays }, (_, i) => {
    const angle = (i / rays) * Math.PI * 2;
    const reach = radius * (i % 2 ? 0.62 : 1);
    const at = (r: number) => `${(cx + Math.cos(angle) * r).toFixed(1)} ${(cy + Math.sin(angle) * r).toFixed(1)}`;
    return `<path d="M${at(radius * 0.16)}L${at(reach)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  }).join('');
}

function bulbs(path: string, points: [number, number][], color: string = C.amber): string {
  return (
    `<path d="${path}" fill="none" stroke="${C.sky}" stroke-width="2"/>` +
    points
      .map(([x, y]) => `<circle cx="${x}" cy="${y + 7}" r="13" fill="${color}" opacity=".28"/><circle cx="${x}" cy="${y + 7}" r="6" fill="${color}"/>`)
      .join('')
  );
}

const disco = (): string => {
  const rows = [-44, -26, -8, 10, 28, 46];
  const tiles = rows
    .map((y, row) => {
      const half = Math.sqrt(62 * 62 - y * y);
      return [-0.8, -0.48, -0.16, 0.16, 0.48, 0.8]
        .map((x, column) => {
          const fill = (row + column * 2) % 5 === 0 ? C.white : (row * 3 + column) % 4 === 0 ? C.amber : (row + column) % 3 === 0 ? C.blue : C.sky;
          return `<rect x="${(150 + x * half - half * 0.14).toFixed(1)}" y="${130 + y - 7.5}" width="${(half * 0.28).toFixed(1)}" height="15" fill="${fill}"/>`;
        })
        .join('');
    })
    .join('');
  const hands = [28, 74, 118, 176, 224, 268]
    .map((x, i) => {
      const y = 318 + (i % 2) * 22;
      const lean = i % 2 ? 14 : -12;
      return `<circle cx="${x}" cy="${y + 34}" r="19"/><path d="M${x - 13} ${y + 60}L${x + lean - 10} ${y - 18}M${x + 14} ${y + 60}L${x + lean + 20} ${y - 6}" stroke="${C.ink}" stroke-width="11" stroke-linecap="round"/>`;
    })
    .join('');
  return `<rect width="300" height="400" fill="${C.night}"/>
  <path d="M150 130-70 400H70Z" fill="${C.blue}" opacity=".7"/><path d="M150 130 102 400h96Z" fill="${C.amber}" opacity=".6"/><path d="M150 130 236 400h140Z" fill="${C.peony}" opacity=".65"/>
  <path d="M150 0v70" stroke="${C.sky}" stroke-width="3"/><circle cx="150" cy="130" r="62" fill="${C.ink}"/><g>${tiles}</g>
  <path d="M112 92a54 54 0 0 1 34-17" stroke="${C.white}" stroke-width="5" fill="none" stroke-linecap="round"/>
  <g fill="${C.white}" opacity=".85"><circle cx="38" cy="60" r="5"/><circle cx="84" cy="190" r="4"/><circle cx="256" cy="44" r="6"/><circle cx="232" cy="206" r="4"/><circle cx="40" cy="246" r="6"/><circle cx="274" cy="140" r="4"/></g>
  <g fill="${C.ink}">${hands}<path d="M0 372q75-22 150 0t150 0v28H0Z"/></g>`;
};

const toast = (): string => {
  const flute = (x: number, y: number, turn: number, skin: string, sleeve: string) => `<g transform="translate(${x} ${y}) rotate(${turn})">
    <path d="M-25-138h50l-9 96q-2 22-16 24-14-2-16-24Z" fill="${C.white}" opacity=".45"/><path d="M-22-104h44l-6 62q-2 20-16 22-14-2-16-22Z" fill="${C.amber}"/>
    <g fill="${C.white}"><circle cx="-6" cy="-60" r="3"/><circle cx="6" cy="-78" r="2.5"/><circle cx="1" cy="-44" r="2.5"/><circle cx="-9" cy="-90" r="2"/></g>
    <path d="M0-18V70" stroke="${C.white}" stroke-width="5"/><path d="M-18 200-13 40q0-16 13-16t13 16l8 160Z" fill="${sleeve}"/><rect x="-17" y="12" width="34" height="44" rx="16" fill="${skin}"/><path d="M-17 26h30M-17 38h28" stroke="${C.ink}" stroke-opacity=".18" stroke-width="3" stroke-linecap="round"/></g>`;
  return `<rect width="300" height="400" fill="${C.blue}"/><circle cx="150" cy="150" r="150" fill="${C.sky}" opacity=".5"/><circle cx="150" cy="132" r="86" fill="${C.white}" opacity=".55"/>
  ${flute(150, 262, 0, C.skinC, C.ink)}${flute(82, 284, 24, C.skinA, C.white)}${flute(218, 284, -24, C.skinB, C.tomato)}
  ${spark(150, 120, 44, 14, C.white, 3)}<g fill="${C.amber}"><circle cx="104" cy="76" r="6"/><circle cx="186" cy="58" r="5"/><circle cx="214" cy="104" r="4"/><circle cx="132" cy="40" r="4"/><circle cx="76" cy="120" r="4"/></g>`;
};

const cake = (): string => {
  const tier = (x: number, y: number, width: number, height: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="5" fill="${fill}"/>` +
    Array.from({ length: Math.floor(width / 20) }, (_, i) => `<rect x="${x + 4 + i * 20}" y="${y}" width="13" height="${14 + ((i * 7) % 4) * 6}" rx="6.5" fill="${C.amber}"/>`).join('') +
    `<rect x="${x}" y="${y}" width="${width}" height="9" rx="4" fill="${C.amber}"/>`;
  return `<rect width="300" height="400" fill="${C.peony}"/><path d="M0 34q75 52 150 22T300 40" stroke="${C.white}" stroke-width="2.5" fill="none"/>
  <g>${[[20, 48, C.white], [62, 64, C.blue], [106, 68, C.amber], [150, 58, C.white], [194, 46, C.tomato], [238, 40, C.white], [280, 40, C.blue]].map(([x, y, fill]) => `<path d="M${Number(x) - 15} ${y}h30l-15 30Z" fill="${fill}"/>`).join('')}</g>
  <rect y="330" width="300" height="70" fill="${C.white}"/><path d="M0 330h300" stroke="${C.ink}" stroke-opacity=".15" stroke-width="4"/>
  <ellipse cx="150" cy="336" rx="112" ry="13" fill="${C.tint}"/><rect x="138" y="336" width="24" height="26" fill="${C.sky}"/><ellipse cx="150" cy="364" rx="46" ry="7" fill="${C.sky}"/>
  ${tier(62, 258, 176, 74, C.white)}${tier(88, 194, 124, 66, C.tint)}${tier(114, 140, 72, 56, C.white)}
  <g><circle cx="139" cy="104" r="8" fill="${C.skinB}"/><path d="M128 140l4-26h14l4 26Z" fill="${C.ink}"/><circle cx="162" cy="106" r="8" fill="${C.skinA}"/><path d="M148 140l10-25h9l11 25Z" fill="${C.white}"/></g>
  <g fill="${C.tomato}"><circle cx="78" cy="304" r="7"/><circle cx="150" cy="312" r="7"/><circle cx="222" cy="302" r="7"/><circle cx="106" cy="238" r="6"/><circle cx="196" cy="240" r="6"/></g>
  ${confetti(26, 300, 90, 320, 11, [C.white, C.amber, C.blue])}`;
};

const bouquet = (): string => {
  const arm = (x: number, reachX: number, reachY: number, skin: string, sleeve: string) =>
    `<path d="M${x} 420L${reachX} ${reachY + 64}" stroke="${sleeve}" stroke-width="36" stroke-linecap="round"/><path d="M${(x + reachX) / 2} ${(reachY + 484) / 2}L${reachX} ${reachY}" stroke="${skin}" stroke-width="21" stroke-linecap="round"/><path d="M${reachX} ${reachY}l-13-25M${reachX} ${reachY - 2}l-3-31M${reachX + 2} ${reachY}l9-29M${reachX + 4} ${reachY + 4}l17-20" stroke="${skin}" stroke-width="8" stroke-linecap="round"/>`;
  const flower = (x: number, y: number, r: number, fill: string, heart: string) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2;
      return `<circle cx="${(x + Math.cos(a) * r * 0.62).toFixed(1)}" cy="${(y + Math.sin(a) * r * 0.62).toFixed(1)}" r="${(r * 0.52).toFixed(1)}" fill="${fill}"/>`;
    }).join('') + `<circle cx="${x}" cy="${y}" r="${(r * 0.4).toFixed(1)}" fill="${heart}"/>`;
  return `<rect width="300" height="400" fill="${C.sky}"/><circle cx="246" cy="52" r="30" fill="${C.white}" opacity=".9"/><path d="M-10 300q80-46 170-20t150-14v160H-10Z" fill="${C.leaf}"/>
  ${arm(46, 78, 232, C.skinC, C.amber)}${arm(150, 142, 214, C.skinA, C.peony)}${arm(236, 208, 222, C.skinB, C.white)}${arm(300, 262, 262, C.skinD, C.tomato)}
  <g transform="rotate(-24 150 100)"><path d="M138 120l-14 66h52l-14-66Z" fill="${C.clover}"/><path d="M132 148h36l3 16h-42Z" fill="${C.white}"/><g fill="${C.clover}"><ellipse cx="96" cy="104" rx="26" ry="11" transform="rotate(28 96 104)"/><ellipse cx="206" cy="102" rx="26" ry="11" transform="rotate(-28 206 102)"/><ellipse cx="150" cy="42" rx="11" ry="24"/></g>
  ${flower(114, 84, 25, C.white, C.amber)}${flower(186, 82, 25, C.peony, C.white)}${flower(150, 62, 26, C.tomato, C.amber)}${flower(132, 116, 24, C.peony, C.amber)}${flower(170, 116, 25, C.white, C.amber)}${flower(150, 92, 23, C.amber, C.tomato)}</g>
  <g stroke="${C.white}" stroke-width="4" stroke-linecap="round"><path d="M48 58l24 12M36 92l26 3M232 148l20 14M224 170l12 18"/></g>`;
};

const dance = (): string => `<rect width="300" height="400" fill="${C.ink}"/><path d="M0 300h300v100H0Z" fill="${C.amber}"/><path d="M0 300h300" stroke="${C.night}" stroke-width="5"/>
  ${bulbs('M-10 40q80 66 160 34t160-24', [[18, 60], [58, 80], [100, 86], [142, 78], [184, 64], [228, 54], [272, 50]])}${bulbs('M-10 110q90 40 170 10t150-34', [[30, 124], [78, 134], [126, 130], [214, 104], [262, 92]], C.white)}
  <ellipse cx="150" cy="352" rx="104" ry="13" fill="${C.ink}" opacity=".3"/>
  <path d="M166 206 246 344q-60 18-118 4Z" fill="${C.white}"/><path d="M166 206l26 140M166 206l54 142" stroke="${C.tint}" stroke-width="4"/><path d="M150 168h30l8 44h-36Z" fill="${C.white}"/><circle cx="168" cy="146" r="18" fill="${C.skinB}"/><path d="M152 148q-4-26 18-26 20 0 18 28 8 14-2 22-2-18-14-26-12 2-20 2Z" fill="${C.skinD}"/>
  <path d="M92 208h42l-4 78 8 62h-18l-12-50-8 50H82l8-62Z" fill="${C.blue}"/><path d="M96 166h34q10 2 10 20l-4 40H90l-4-40q0-18 10-20Z" fill="${C.blue}"/><path d="M107 166h12l-6 20Z" fill="${C.white}"/><circle cx="113" cy="144" r="18" fill="${C.skinC}"/><path d="M95 142q0-22 19-22t18 20q-18-6-37 2Z" fill="${C.night}"/>
  <path d="M134 180l32 18" stroke="${C.blue}" stroke-width="13" stroke-linecap="round"/><path d="M92 180 58 134 84 96" stroke="${C.blue}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M180 178 210 136 92 92" stroke="${C.skinB}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  ${confetti(30, 300, 180, 390, 5, [C.white, C.peony, C.sky])}`;

const shoes = (): string => {
  const floor = Array.from({ length: 5 }, (_, row) =>
    Array.from({ length: 7 }, (_, column) => ((row + column) % 2 ? `<rect x="${column * 46 - 10}" y="${280 + row * 26}" width="46" height="26" fill="${C.ink}"/>` : '')).join(''),
  ).join('');
  const shoe = (x: number, y: number, fill: string, sock: string, flip = 1) =>
    `<g transform="translate(${x} ${y}) scale(${flip} 1)"><rect x="-11" y="-44" width="22" height="32" fill="${sock}"/><path d="M-15-16h28q4 12 22 14 10 2 10 12v6h-62q-4-18 2-32Z" fill="${fill}"/><path d="M-19 14h64" stroke="${C.white}" stroke-width="6" stroke-linecap="round"/><path d="M8-8l8 4M14-2l8 3" stroke="${C.white}" stroke-width="3" stroke-linecap="round"/></g>`;
  const scallops = Array.from({ length: 9 }, (_, i) => `<circle cx="${i * 38 - 2}" cy="252" r="20" fill="${C.white}"/>`).join('');
  return `<rect width="300" height="400" fill="${C.tint}"/>${floor}<rect y="190" width="300" height="92" fill="${C.night}"/>
  ${shoe(70, 334, C.tomato, C.white)}${shoe(118, 344, C.tomato, C.white)}${shoe(236, 336, C.amber, C.sky, -1)}${shoe(194, 348, C.amber, C.sky, -1)}
  <path d="M0 96h300v156H0Z" fill="${C.white}"/>${scallops}<g stroke="${C.tint}" stroke-width="7"><path d="M36 100v160M92 100v162M150 100v160M208 100v162M264 100v160"/></g><rect y="84" width="300" height="20" fill="${C.sky}"/>
  <g><circle cx="76" cy="62" r="28" fill="${C.white}"/><circle cx="76" cy="62" r="17" fill="${C.tint}"/><path d="M64 60l10-12 16 8-6 16-16 2Z" fill="${C.peony}"/><path d="M190 84V40h26v44Z" fill="${C.white}" opacity=".8"/><path d="M190 56h26v28h-26Z" fill="${C.tomato}"/><path d="M122 84V30M118 30v14h8V30" stroke="${C.ink}" stroke-width="3.5" fill="none"/><circle cx="252" cy="70" r="14" fill="${C.amber}"/></g>`;
};

const dog = (): string => `<rect width="300" height="400" fill="${C.amber}"/><circle cx="150" cy="190" r="170" fill="${C.white}" opacity=".28"/>
  <path d="M52 400q0-96 98-96t98 96Z" fill="${C.skinD}"/><path d="M112 400q0-70 38-70t38 70Z" fill="${C.white}"/>
  <path d="M74 122Q40 96 36 150q-4 60 34 84 16-50 22-96Z" fill="${C.skinD}"/><path d="M226 122q34-26 38 28 4 60-34 84-16-50-22-96Z" fill="${C.skinD}"/>
  <path d="M74 178q0-86 76-86t76 86q0 112-76 112T74 178Z" fill="${C.skinC}"/><path d="M128 96q22-6 44 0l-8 92h-28Z" fill="${C.white}"/><ellipse cx="150" cy="226" rx="46" ry="40" fill="${C.white}"/>
  <circle cx="112" cy="172" r="15" fill="${C.night}"/><circle cx="188" cy="172" r="15" fill="${C.night}"/><g fill="${C.white}"><circle cx="117" cy="166" r="6"/><circle cx="193" cy="166" r="6"/></g>
  <path d="M130 204q20-12 40 0-2 18-20 22-18-4-20-22Z" fill="${C.night}"/><path d="M150 226v14M150 240q-14 14-28 2M150 240q14 14 28 2" stroke="${C.night}" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M138 246h24v18q-2 16-12 16t-12-16Z" fill="${C.peony}"/>
  <g fill="${C.tomato}"><path d="M150 320 92 292q-8 28 0 56Z"/><path d="M150 320l58-28q8 28 0 56Z"/><rect x="136" y="304" width="28" height="32" rx="8"/></g><g fill="${C.white}"><circle cx="108" cy="312" r="4"/><circle cx="114" cy="330" r="4"/><circle cx="192" cy="312" r="4"/><circle cx="186" cy="330" r="4"/></g>`;

const car = (): string => `<rect width="400" height="300" fill="${C.sky}"/><circle cx="330" cy="56" r="26" fill="${C.white}"/><path d="M0 176q90-44 190-22t210-10v60H0Z" fill="${C.leaf}"/><rect y="196" width="400" height="104" fill="${C.ink}"/><path d="M190 196h20l34 104h-88Z" fill="${C.white}" opacity=".16"/>
  <path d="M112 150q8-72 40-78h96q32 6 40 78Z" fill="${C.tomato}"/><path d="M130 142q6-50 28-56h84q22 6 28 56Z" fill="${C.night}"/><path d="M146 134q6-34 18-38h30l-18 38Z" fill="${C.sky}" opacity=".6"/>
  <g><circle cx="176" cy="118" r="13" fill="${C.skinB}"/><path d="M160 142q2-14 16-14t16 14Z" fill="${C.white}"/><circle cx="222" cy="116" r="13" fill="${C.skinA}"/><path d="M206 142q2-14 16-14t16 14Z" fill="${C.blue}"/><path d="M164 112q4-16 22-12 10 12 0 30 10-2 12 8-16-2-18-22Z" fill="${C.skinD}"/></g>
  <path d="M86 150q4-12 18-12h192q14 0 18 12l8 60q0 12-12 12H90q-12 0-12-12Z" fill="${C.tomato}"/><g fill="${C.amber}"><rect x="90" y="162" width="34" height="18" rx="6"/><rect x="276" y="162" width="34" height="18" rx="6"/></g><rect x="84" y="206" width="232" height="13" rx="6" fill="${C.tint}"/>
  <rect x="140" y="154" width="120" height="42" rx="3" fill="${C.white}"/><text x="200" y="172" text-anchor="middle" font-family="'Special Gothic Expanded One', Arial Black, sans-serif" font-size="13" fill="${C.ink}">Just</text><text x="200" y="189" text-anchor="middle" font-family="'Special Gothic Expanded One', Arial Black, sans-serif" font-size="13" fill="${C.ink}">married</text>
  <rect x="96" y="216" width="36" height="28" rx="8" fill="${C.night}"/><rect x="268" y="216" width="36" height="28" rx="8" fill="${C.night}"/>
  <g stroke="${C.white}" stroke-width="2.5" fill="none"><path d="M160 219q-14 24-30 42M188 219q0 26-8 50M214 219q4 24 16 44M240 219q14 18 34 34"/></g>
  <g><rect x="116" y="254" width="22" height="26" rx="3" fill="${C.amber}" transform="rotate(24 127 267)"/><rect x="168" y="262" width="22" height="26" rx="3" fill="${C.tint}" transform="rotate(-12 179 275)"/><rect x="222" y="258" width="22" height="26" rx="3" fill="${C.peony}" transform="rotate(18 233 271)"/><rect x="266" y="248" width="22" height="26" rx="3" fill="${C.amber}" transform="rotate(-26 277 261)"/></g>
  ${confetti(34, 400, 10, 190, 23, [C.white, C.amber, C.peony, C.blue])}`;

const candles = (): string => {
  const next = sequence(91);
  const bokeh = Array.from({ length: 22 }, (_, i) => `<circle cx="${(next() * 300).toFixed(0)}" cy="${(next() * 210).toFixed(0)}" r="${(9 + next() * 20).toFixed(0)}" fill="${[C.amber, C.blue, C.peony, C.sky][i % 4]}" opacity="${(0.28 + next() * 0.4).toFixed(2)}"/>`).join('');
  const candle = (x: number, y: number, height: number) =>
    `<circle cx="${x}" cy="${y - 20}" r="44" fill="${C.amber}" opacity=".28"/><rect x="${x - 10}" y="${y}" width="20" height="${height}" fill="${C.white}"/><path d="M${x - 10} ${y}h8v26q-4 8-8 0Z" fill="${C.tint}"/><path d="M${x} ${y - 44}q17 22 0 40-17-18 0-40Z" fill="${C.amber}"/><path d="M${x} ${y - 28}q8 12 0 22-8-10 0-22Z" fill="${C.white}"/>`;
  const qr = [[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2], [5, 0], [6, 0], [7, 0], [5, 1], [7, 1], [5, 2], [6, 2], [7, 2], [0, 5], [1, 5], [2, 5], [0, 6], [2, 6], [0, 7], [1, 7], [2, 7], [4, 3], [3, 4], [5, 4], [6, 5], [4, 6], [7, 6], [5, 7], [3, 2], [4, 1], [7, 4], [1, 3]]
    .map(([x, y]) => `<rect x="${196 + x! * 6}" y="${232 + y! * 6}" width="6" height="6"/>`)
    .join('');
  return `<rect width="300" height="400" fill="${C.night}"/>${bokeh}<path d="M0 318h300v82H0Z" fill="${C.white}"/><path d="M0 318h300v9H0Z" fill="${C.tint}"/>
  ${candle(58, 212, 112)}${candle(102, 254, 72)}${candle(142, 236, 88)}<ellipse cx="100" cy="328" rx="74" ry="9" fill="${C.sky}"/>
  <path d="M180 214h80v106h-80Z" fill="${C.white}"/><path d="M260 214l14 10v98l-14-2Z" fill="${C.sky}"/><g fill="${C.ink}">${qr}</g><path d="M196 296h48M204 306h32" stroke="${C.blue}" stroke-width="5" stroke-linecap="round"/>
  <g fill="${C.leaf}"><ellipse cx="24" cy="334" rx="30" ry="9" transform="rotate(-14 24 334)"/><ellipse cx="62" cy="350" rx="30" ry="9" transform="rotate(10 62 350)"/><ellipse cx="226" cy="346" rx="34" ry="9" transform="rotate(-8 226 346)"/><ellipse cx="282" cy="340" rx="26" ry="9" transform="rotate(16 282 340)"/></g><g fill="${C.peony}"><circle cx="44" cy="344" r="11"/><circle cx="250" cy="350" r="12"/><circle cx="274" cy="358" r="8"/></g>`;
};

const sparklers = (): string => {
  const guest = (x: number, y: number, facing: number, skin: string, coat: string) =>
    `<g transform="translate(${x} ${y}) scale(${facing} 1)"><path d="M-26 400q-4-240 4-262 22-22 44 0 8 22 4 262Z" fill="${coat}"/><circle cx="0" cy="100" r="22" fill="${skin}"/><path d="M14 152 62 84 70 34" stroke="${coat}" stroke-width="17" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="71" cy="30" r="10" fill="${skin}"/></g>`;
  return `<rect width="300" height="400" fill="${C.night}"/><path d="M96 400 138 210h24l42 190Z" fill="${C.blue}"/>
  ${guest(26, 130, 1, C.skinC, C.ink)}${guest(274, 124, -1, C.skinA, C.ink)}${guest(-4, 214, 1, C.skinB, C.tomato)}${guest(304, 208, -1, C.skinD, C.peony)}
  <g><path d="M112 400l8-96q2-18 18-18t16 18l2 96Z" fill="${C.ink}"/><circle cx="136" cy="262" r="17" fill="${C.skinC}"/><path d="M152 300q4-14 18-14t18 14l28 100h-72Z" fill="${C.white}"/><circle cx="168" cy="264" r="16" fill="${C.skinB}"/><path d="M152 262q0-18 17-18t17 20q4 22-4 36-2-26-12-38Z" fill="${C.skinD}"/><path d="M146 312q10 10 18 0" stroke="${C.skinB}" stroke-width="8" stroke-linecap="round" fill="none"/></g>
  ${spark(100, 132, 50, 22, C.amber, 2.5)}${spark(100, 132, 26, 14, C.white, 3)}${spark(200, 126, 50, 22, C.amber, 2.5)}${spark(200, 126, 26, 14, C.white, 3)}${spark(68, 224, 38, 18, C.amber, 2.5)}${spark(68, 224, 18, 12, C.white, 2.5)}${spark(232, 216, 38, 18, C.amber, 2.5)}${spark(232, 216, 18, 12, C.white, 2.5)}`;
};

const balloons = (): string => {
  const balloon = (x: number, y: number, r: number, fill: string) =>
    `<path d="M${x} ${y + r * 1.2}Q${(x + 150) / 2} ${y + 150} 152 330" stroke="${C.white}" stroke-width="2" fill="none"/><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.18}" fill="${fill}"/><path d="M${x - 6} ${y + r * 1.17 + 8}h12l-6-10Z" fill="${fill}"/><path d="M${x - r * 0.5} ${y - r * 0.5}q${r * 0.12}-${r * 0.34} ${r * 0.42}-${r * 0.42}" stroke="${C.white}" stroke-width="5" stroke-linecap="round" fill="none" opacity=".85"/>`;
  return `<rect width="300" height="400" fill="${C.blue}"/><g fill="${C.white}" opacity=".22"><path d="M-20 92q30-34 64-14 26-26 54 2 34-4 34 20H-20Z"/><path d="M196 178q22-26 48-10 22-18 42 4 26-2 26 18H196Z"/></g>
  ${balloon(92, 96, 40, C.amber)}${balloon(206, 88, 42, C.white)}${balloon(148, 66, 42, C.tomato)}${balloon(70, 170, 36, C.white)}${balloon(232, 168, 37, C.peony)}${balloon(116, 166, 38, C.peony)}${balloon(184, 162, 40, C.amber)}${balloon(150, 206, 34, C.sky)}
  <path d="M150 420 152 336" stroke="${C.white}" stroke-width="42" stroke-linecap="round"/><rect x="132" y="308" width="40" height="46" rx="18" fill="${C.skinB}"/><path d="M134 324h30M134 337h28" stroke="${C.ink}" stroke-opacity=".2" stroke-width="3.5" stroke-linecap="round"/><path d="M131 366h42" stroke="${C.ink}" stroke-width="5"/>`;
};

const dj = (): string => {
  const deck = (x: number, label: string) =>
    `<rect x="${x - 78}" y="92" width="156" height="156" rx="10" fill="${C.tint}"/><circle cx="${x}" cy="170" r="66" fill="${C.night}"/><circle cx="${x}" cy="170" r="52" fill="none" stroke="${C.blue}" stroke-width="2"/><circle cx="${x}" cy="170" r="40" fill="none" stroke="${C.blue}" stroke-width="2"/><circle cx="${x}" cy="170" r="23" fill="${label}"/><circle cx="${x}" cy="170" r="4" fill="${C.white}"/><path d="M${x - 44} 132a58 58 0 0 1 30-18" stroke="${C.white}" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M${x + 64} 108v66l-20 26" stroke="${C.ink}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  return `<rect width="400" height="300" fill="${C.ink}"/><path d="M60 0 10 300h120Z" fill="${C.peony}" opacity=".45"/><path d="M340 0 270 300h130Z" fill="${C.blue}" opacity=".75"/><rect x="0" y="78" width="400" height="190" fill="${C.sky}"/><rect y="262" width="400" height="38" fill="${C.night}"/>
  ${deck(92, C.tomato)}${deck(308, C.amber)}<rect x="176" y="92" width="48" height="156" rx="6" fill="${C.white}"/><g stroke="${C.ink}" stroke-width="4"><path d="M190 112v62M210 112v62"/></g><g fill="${C.tomato}"><rect x="183" y="128" width="14" height="9" rx="2"/><rect x="203" y="152" width="14" height="9" rx="2"/></g><g fill="${C.blue}"><circle cx="190" cy="198" r="6"/><circle cx="210" cy="198" r="6"/><circle cx="190" cy="220" r="6"/><circle cx="210" cy="220" r="6"/></g>
  <path d="M-20 320Q30 250 78 214" stroke="${C.white}" stroke-width="40" stroke-linecap="round"/><path d="M56 232 92 196" stroke="${C.skinC}" stroke-width="25" stroke-linecap="round"/><path d="M92 196l14-20M96 198l22-12M94 204l24-2" stroke="${C.skinC}" stroke-width="9" stroke-linecap="round"/>
  <path d="M150 30a50 50 0 0 1 100 0" stroke="${C.amber}" stroke-width="13" fill="none"/><rect x="136" y="22" width="26" height="44" rx="11" fill="${C.amber}"/><rect x="238" y="22" width="26" height="44" rx="11" fill="${C.amber}"/>`;
};

const portrait = { width: 300, height: 400 };
const landscape = { width: 400, height: 300 };

export const SCENES: readonly Scene[] = [
  { id: 'dance', ...portrait, title: 'The first dance', body: dance() },
  { id: 'toast', ...portrait, title: 'Three glasses, one toast', body: toast() },
  { id: 'disco', ...portrait, title: 'Hands up under the disco ball', body: disco() },
  { id: 'shoes', ...portrait, title: 'Found the kids', body: shoes() },
  { id: 'car', ...landscape, title: 'Off they go', body: car() },
  { id: 'cake', ...portrait, title: 'Before anyone cut it', body: cake() },
  { id: 'bouquet', ...portrait, title: 'Four hands, one bouquet', body: bouquet() },
  { id: 'dog', ...portrait, title: 'Best dressed guest', body: dog() },
  { id: 'candles', ...portrait, title: 'Table nine', body: candles() },
  { id: 'sparklers', ...portrait, title: 'Sparkler tunnel', body: sparklers() },
  { id: 'balloons', ...portrait, title: 'Someone let go right after this', body: balloons() },
  { id: 'dj', ...landscape, title: 'One more song', body: dj() },
];

export function sceneById(id: string): Scene {
  const scene = SCENES.find((candidate) => candidate.id === id);
  if (!scene) throw new Error(`Unknown scene: ${id}`);
  return scene;
}

export function sceneSvg(scene: Scene): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${scene.width} ${scene.height}" width="${scene.width}" height="${scene.height}">${scene.body}</svg>`;
}
