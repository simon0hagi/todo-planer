/**
 * Muss als erstes Modul laufen (main.tsx). Die Content-Security-Policy des lokalen Servers
 * (docs/OPERATIONS.md) verbietet `unsafe-eval`. Zod prüft sonst mit `new Function` und kompiliert
 * Schemas; unter der CSP meldet der Browser das als Verstoß, auch wenn Zod den Fehler abfängt.
 * `jitless` schaltet beides ab; die Prüfung bleibt gleich, nur ohne erzeugten Code.
 */
import { z } from 'zod';

z.config({ jitless: true });
