/** Prüfung der Kopplungs-Eingaben und Texte zu Abgleichfehlern. */
import { z } from 'zod';
import type { SyncErrorCode } from '../../core';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const pairingSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Gib die Server-Adresse ein.')
    .max(2000, 'Die Adresse ist zu lang.')
    .refine((s) => {
      try {
        const u = new URL(s);
        if (u.username || u.password) return false;
        return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname));
      } catch {
        return false;
      }
    }, 'Die Adresse muss mit https:// beginnen (http:// nur für den lokalen Testserver).'),
  key: z
    .string()
    .trim()
    .min(16, 'Der Sync-Schlüssel ist zu kurz. Kopier ihn vollständig.')
    .max(256, 'Der Sync-Schlüssel ist zu lang.')
    .regex(/^[\x21-\x7e]+$/, 'Der Sync-Schlüssel enthält ungültige Zeichen, zum Beispiel Leerzeichen.'),
});

export type PairingInput = z.infer<typeof pairingSchema>;

export function validatePairing(url: string, key: string): { ok: true; value: PairingInput } | { ok: false; errors: { url?: string; key?: string } } {
  const result = pairingSchema.safeParse({ url, key });
  if (result.success) return { ok: true, value: result.data };
  const errors: { url?: string; key?: string } = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if ((field === 'url' || field === 'key') && !errors[field]) errors[field] = issue.message;
  }
  return { ok: false, errors };
}

export const SYNC_ERROR_TEXT: Record<SyncErrorCode, string> = {
  network: 'Der Server ist nicht erreichbar. Prüf die Adresse und deine Internetverbindung.',
  auth: 'Der Sync-Schlüssel passt nicht. Kopier ihn noch einmal aus der Google-Tabelle.',
  version: 'Server und Website passen nicht zusammen. Aktualisier den Server oder lade die Seite neu.',
  bad_request: 'Der Server hat die Anfrage abgelehnt. Prüf die Server-Adresse.',
  busy: 'Der Server ist gerade beschäftigt. Versuch es gleich noch einmal.',
  server: 'Auf dem Server ist ein Fehler aufgetreten. Versuch es später noch einmal.',
};
