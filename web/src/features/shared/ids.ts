/** Neue ids für Datensätze: UUID v4 in Kleinbuchstaben (DATA-MODEL.md). */
export function newId(): string {
  return crypto.randomUUID().toLowerCase();
}
