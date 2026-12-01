import { hasValidCoordinates } from "../utils/location.js";

const FINDER_PATH = "/find-yard-sale";
const DRAFT_KEY = "yard-sailor-save-search-return";
const SEARCH_RETURN_TTL = 15 * 60 * 1000;

export const SEARCH_RETURN_PARAM = "resumeSearch";

export function rememberSearchForSignIn(storage, search, now = Date.now()) {
  try {
    const token = crypto.randomUUID();
    storage.setItem(DRAFT_KEY, JSON.stringify({ token, expires: now + SEARCH_RETURN_TTL, search }));
    return `${FINDER_PATH}?${SEARCH_RETURN_PARAM}=${token}`;
  } catch {
    return FINDER_PATH;
  }
}

export function takeSearchAfterSignIn(storage, token, now = Date.now()) {
  try {
    const draft = JSON.parse(storage.getItem(DRAFT_KEY));
    if (!draft) return null;
    if (!Number.isFinite(draft.expires) || draft.expires <= now) {
      storage.removeItem(DRAFT_KEY);
      return null;
    }
    if (draft.token !== token) return null;

    storage.removeItem(DRAFT_KEY);
    const search = draft.search;
    if (!hasValidCoordinates(search?.latitude, search?.longitude) ||
      typeof search.location_label !== "string" || !search.location_label.trim()) return null;
    return search;
  } catch {
    return null;
  }
}
