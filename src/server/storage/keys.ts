/** Object layout: everything an event owns sits under one prefix. */
export const storageKeys = {
  original: (eventId: string, mediaId: string, extension: string) => `events/${eventId}/${mediaId}/photo.${extension}`,
  thumbnail: (eventId: string, mediaId: string) => `events/${eventId}/${mediaId}/thumb.jpg`,
  clean: (eventId: string, mediaId: string) => `events/${eventId}/${mediaId}/clean.jpg`,
  cover: (eventId: string, version: string, extension: string) => `events/${eventId}/cover/${version}.${extension}`,
};

const SAFE_KEY = /^events\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.[a-z0-9]+$/;

export function isSafeKey(key: string): boolean {
  return SAFE_KEY.test(key);
}
