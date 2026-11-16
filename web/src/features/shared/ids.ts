/** Neue ids für Datensätze: UUID v4 in Kleinbuchstaben (DATENMODELL.md). */
export function newId(): string {
  return crypto.randomUUID().toLowerCase();
}
