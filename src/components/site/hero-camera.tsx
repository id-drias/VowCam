'use client';

import { useRef, useState } from 'react';
import { CameraFront } from '@/components/brand/camera-front';
import { Print } from '@/components/brand/scene';
import { SCENES } from '@/lib/scenes';

const ROLL = 25;
const PORTRAITS = SCENES.filter((scene) => scene.height > scene.width);

/** Where each new print lands. Repeats once the pile has gone round. */
const SPOTS = [
  { x: -78, y: 47, turn: -7 },
  { x: 72, y: 43, turn: 6 },
  { x: -4, y: 55, turn: -1.5 },
  { x: -122, y: 34, turn: 5 },
  { x: 118, y: 32, turn: -8 },
  { x: 38, y: 58, turn: 8 },
  { x: -44, y: 60, turn: 3 },
];

interface Shot {
  key: number;
  scene: number;
  spot: number;
  fresh: boolean;
}

/** Press the shutter: the page flashes to its negative, a print drops, the counter winds on. */
export function HeroCamera() {
  const nextKey = useRef(3);
  const [left, setLeft] = useState(ROLL);
  const [pressed, setPressed] = useState(false);
  const [flash, setFlash] = useState(0);
  const [shots, setShots] = useState<Shot[]>([
    { key: 0, scene: 0, spot: 0, fresh: false },
    { key: 1, scene: 2, spot: 1, fresh: false },
    { key: 2, scene: 6, spot: 2, fresh: false },
  ]);

  function shoot() {
    if (pressed) return;
    setPressed(true);
    setTimeout(() => setPressed(false), 140);
    setFlash((count) => count + 1);
    setLeft((count) => (count > 1 ? count - 1 : ROLL));
    const key = nextKey.current++;
    setShots((current) => [
      ...current.slice(-6),
      { key, scene: (key * 2 + 1) % PORTRAITS.length, spot: key % SPOTS.length, fresh: true },
    ]);
  }

  return (
    <div className="relative">
      {flash > 0 && <div key={flash} className="negative-flash" aria-hidden="true" />}
      <div className="relative mx-auto max-w-[640px] pb-[25%]">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 aspect-[640/408]">
          {shots.map((shot) => {
            const spot = SPOTS[shot.spot]!;
            return (
              <div
                key={shot.key}
                className={shot.fresh ? 'print-drop absolute left-1/2 w-[29%]' : 'absolute left-1/2 w-[29%]'}
                style={{
                  top: '42%',
                  ['--land' as string]: `translate(calc(-50% + ${spot.x}%), ${spot.y}%) rotate(${spot.turn}deg)`,
                  transform: 'var(--land)',
                }}
              >
                <Print scene={PORTRAITS[shot.scene]!} />
              </div>
            );
          })}
        </div>
        <button
          type="button"
          onClick={shoot}
          className="relative block w-full rounded-[7%] transition-transform duration-100 active:scale-[0.992]"
        >
          <span className="sr-only">Take a picture with this camera:</span>
          <CameraFront title="Sarah & Leo" note="25 shots each" sleeve="#f0a428" counter={String(left)} pressed={pressed} />
        </button>
      </div>
      <p className="sr-only" role="status">
        {flash > 0 ? `${left} shots left` : ''}
      </p>
    </div>
  );
}
