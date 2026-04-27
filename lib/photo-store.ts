/**
 * In-memory photo store — survives client-side navigation within one session.
 * Photos are NOT persisted to localStorage/sessionStorage (5 MB quota).
 * Only lives for the duration of the onboarding → building flow.
 */

let _photos: string[] = []; // base64 data URLs

export const photoStore = {
  set(photos: string[]) {
    _photos = photos;
  },
  get(): string[] {
    return _photos;
  },
  clear() {
    _photos = [];
  },
};
