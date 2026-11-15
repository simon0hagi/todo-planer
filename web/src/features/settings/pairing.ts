/** Prüfung der Kopplungs-Eingaben und Texte zu Abgleichfehlern. */
import { z } from 'zod';
import type { SyncErrorCode } from '../../core';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** SYNC.md „Festlegungen nach AP3/AP6“: 1–512 Zeichen. */
export const MAX_KEY_LENGTH = 512;

export const pairingSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'Gib die Server-Adresse ein.')
    .max(2000, 'Die Adresse ist zu lang.')
    .refine((s) => {
      try {
        const u = new URL(s);
        if (u.username || u.password || u.hash) return false;
        return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL_HOSTS.has(u.hostname));
      } catch {
        return false;
      }
    }, 'Die Adresse muss mit https:// beginnen (http:// nur für den lokalen Testserver) und darf keine Zugangsdaten enthalten.')
    .refine((s) => !/[?&]key=/i.test(s), 'Der Sync-Schlüssel gehört nicht in die Adresse. Trag ihn nur in das Feld darunter ein.'),
  key: z
    .string()
    .trim()
    .min(1, 'Gib den Sync-Schlüssel ein.')
    .max(MAX_KEY_LENGTH, `Der Sync-Schlüssel ist zu lang (höchstens ${MAX_KEY_LENGTH} Zeichen). Kopier ihn noch einmal.`)
    .refine((s) => !/\s/.test(s), 'Der Sync-Schlüssel enthält Leerzeichen oder Zeilenumbrüche. Kopier ihn noch einmal.'),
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
  version: 'Server und Website passen nicht zusammen. Lade die Seite neu, um die neueste Fassung zu bekommen.',
  bad_request: 'Der Server hat die Anfrage abgelehnt. Prüf die Server-Adresse.',
  busy: 'Der Server ist gerade beschäftigt. Versuch es gleich noch einmal.',
  server: 'Auf dem Server ist ein Fehler aufgetreten. Versuch es später noch einmal.',
};

/**
 * Texte für einen Fehler beim laufenden Abgleich (Status), mit dem, was man jetzt tun kann.
 * Beim Koppeln gelten die Texte oben.
 */
export const SYNC_STATUS_ERROR_TEXT: Record<SyncErrorCode, string> = {
  network: 'Der Server ist nicht erreichbar. Deine Änderungen bleiben auf diesem Gerät und werden später übertragen.',
  auth: 'Der Sync-Schlüssel wird nicht mehr angenommen. Der Abgleich ist angehalten. Entkoppel das Gerät und koppel es neu.',
  version: 'Der Server versteht diese Fassung der Website nicht. Lade die Seite neu, um sie zu aktualisieren.',
  bad_request:
    'Der Server hat die Daten abgelehnt. Der Abgleich pausiert, bis du etwas änderst oder „Jetzt abgleichen“ wählst.',
  busy: 'Der Server ist gerade beschäftigt. Der Abgleich wird von selbst wiederholt.',
  server: 'Auf dem Server ist ein Fehler aufgetreten. Der Abgleich wird von selbst wiederholt.',
};
