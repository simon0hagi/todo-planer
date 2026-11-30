/**
 * Runs before every test file (vite.config.ts `setupFiles`).
 *
 * AP31: the UI language follows the browser ("System") unless a test chooses one. Tests written
 * before AP31 assert German texts, so the browser language is German here. Tests for English set
 * `todo.language` to `en` (or redefine `navigator.languages`) themselves.
 */
const nav = globalThis.navigator as Navigator | undefined;
if (nav) {
  Object.defineProperty(nav, 'languages', { value: ['de-DE', 'de'], configurable: true });
  Object.defineProperty(nav, 'language', { value: 'de-DE', configurable: true });
}
