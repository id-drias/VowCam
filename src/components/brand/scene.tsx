import clsx from 'clsx';
import type { CSSProperties } from 'react';
import type { Scene } from '@/lib/scenes';

export function SceneImage({ scene, className, style }: { scene: Scene; className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox={`0 0 ${scene.width} ${scene.height}`}
      role="img"
      aria-label={scene.title}
      className={clsx('block h-auto w-full', className)}
      style={style}
      preserveAspectRatio="xMidYMid slice"
      dangerouslySetInnerHTML={{ __html: scene.body }}
    />
  );
}

/** A glossy print with its white border. */
export function Print({ scene, className, style }: { scene: Scene; className?: string; style?: CSSProperties }) {
  return (
    <div className={clsx('rounded-print bg-white p-[4.5%] shadow-print', className)} style={style}>
      <SceneImage scene={scene} />
    </div>
  );
}
