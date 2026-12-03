/**
 * Test helper (AP31): recognises German UI text, for scans of the English catalog, the sources and
 * rendered screens in English. Only used in tests.
 */

/** Umlauts and ß, or frequent German words and core terms that have no English spelling. */
export const GERMAN_TEXT = new RegExp(
  [
    '[äöüÄÖÜß]',
    '\\b(?:und|oder|nicht|kein|keine|der|die|das|den|dem|des|ist|sind|wird|mit|für|von|bis|auf|noch|eine?|einen|alle|neue?|neuer|neues|ohne|zum|zur|im|vom|beim|wieder|bitte)\\b',
    '\\b(?:Aufgabe\\w*|Projekt\\w*|Abschnitt\\w*|Einstellungen|Erledigt\\w*|erledigt|Eingang|Papierkorb|Vorlage\\w*|Speichern|Abbrechen|Schließen|Heute|Morgen|Gestern|Demnächst|Planer|Einplanen|Eingeplant|Zeitblock\\w*|Dauer|Erinnerung\\w*|Wiederholung\\w*|Ansicht|Liste|Gerät\\w*|Schlüssel|Abgleich\\w*|Sprache|Suche\\w*|Tastatur|Kürzel|Befehl\\w*|Bearbeiten|Anlegen|Hinzufügen|hinzufügen|Verschieben|Umbenennen|Wiederherstellen|Rückgängig|Fehler|Sichtbar|Priorität|Unteraufgabe\\w*)\\b',
  ].join('|'),
);

/** Texts that stay as they are in every language: the product name and the language names. */
const UNTRANSLATED = /ToDo-Planer|\bDeutsch\b/g;

/** `true` if the text contains German apart from the product name and the language names. */
export function hasGerman(text: string): boolean {
  return GERMAN_TEXT.test(text.replace(UNTRANSLATED, ''));
}
