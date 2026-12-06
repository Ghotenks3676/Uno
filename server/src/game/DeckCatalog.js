/**
 * Authoritative server-side catalog of purchasable deck themes.
 * Prices are enforced strictly on the server; client prices are never trusted.
 */
export const DECK_CATALOG = Object.freeze({
  default: Object.freeze({
    id: 'default',
    price: 0,
    isDefault: true,
  }),
  onepiece: Object.freeze({
    id: 'onepiece',
    price: 800,
    isDefault: false,
  }),
  naruto: Object.freeze({
    id: 'naruto',
    price: 1000,
    isDefault: false,
  }),
  rickandmorty: Object.freeze({
    id: 'rickandmorty',
    price: 1200,
    isDefault: false,
  }),
});

export function getDeckCatalogItem(deckId) {
  if (typeof deckId !== 'string') return null;
  return DECK_CATALOG[deckId] || null;
}

export function isValidDeckId(deckId) {
  return Boolean(getDeckCatalogItem(deckId));
}

export function listDeckCatalog() {
  return Object.values(DECK_CATALOG);
}
