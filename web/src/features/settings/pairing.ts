/** Prüfung der Kopplungs-Eingaben und Texte zu Abgleichfehlern. */
import { z } from 'zod';
import { currentTexts, type Catalog } from '../../app/i18n';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** SYNC.md „Festlegungen nach AP3/AP6“: 1–512 Zeichen. */
export const MAX_KEY_LENGTH = 512;

/** Checks for the pairing inputs; messages in the UI language (AP31). */
export function pairingSchema(t: Catalog = currentTexts()) {
  return z.object({
    url: z
      .string()
      .trim()
      .min(1, t.pairing.urlMissing)
      .max(2000, t.pairing.urlTooLong)
      .refine((s) => {
        try {
          const u = new URL(s);
          if (u.username || u.password || u.hash) return false;
          return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname));
        } catch {
          return false;
        }
      }, t.pairing.urlInvalid)
      .refine((s) => !/[?&]key=/i.test(s), t.pairing.keyInUrl),
    key: z
      .string()
      .trim()
      .min(1, t.pairing.keyMissing)
      .max(MAX_KEY_LENGTH, t.pairing.keyTooLong(MAX_KEY_LENGTH))
      .refine((s) => !/\s/.test(s), t.pairing.keyWhitespace),
  });
}

export type PairingInput = z.infer<ReturnType<typeof pairingSchema>>;

export function validatePairing(
  url: string,
  key: string,
  t: Catalog = currentTexts(),
): { ok: true; value: PairingInput } | { ok: false; errors: { url?: string; key?: string } } {
  const result = pairingSchema(t).safeParse({ url, key });
  if (result.success) return { ok: true, value: result.data };
  const errors: { url?: string; key?: string } = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if ((field === 'url' || field === 'key') && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

// Texts for sync errors (while pairing and during a running sync) are in the i18n catalogs:
// `sync.pairErrors` and `sync.statusErrors`.
