'use client';

import { useCallback } from 'react';
import { call, type Credentials } from '@/client/guest/api';
import type { FirstGalleryPage, GalleryPage, MediaView } from '@/lib/media-view';
import type { MediaKind } from '@/lib/media-rules';
import { useMediaPages, type MediaPages } from './use-media-pages';

interface GalleryOptions extends Credentials {
  slug: string;
  kind: MediaKind | null;
  paused: boolean;
  /** Grows when this phone has delivered something. */
  sentCount: number;
}

/** The shared album as guests see it. */
export function useGallery({ slug, token, key, kind, paused, sentCount }: GalleryOptions): MediaPages<MediaView, FirstGalleryPage> {
  const fetchFrom = useCallback(
    <Page extends GalleryPage>(cursor: string | null) => {
      const query = new URLSearchParams();
      if (kind) query.set('type', kind.toLowerCase());
      if (cursor) query.set('cursor', cursor);
      return call<Page>(`/api/e/${slug}/media?${query}`, { cache: 'no-store' }, { token, key });
    },
    [key, kind, slug, token],
  );
  const fetchFirst = useCallback(() => fetchFrom<FirstGalleryPage>(null), [fetchFrom]);
  return useMediaPages({ fetchPage: fetchFrom, fetchFirst, paused, nudge: sentCount });
}
