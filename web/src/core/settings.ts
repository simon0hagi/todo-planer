/** Wirksame Einstellungen – DATENMODELL.md „settings“. */
import { DEFAULT_SETTINGS, type Settings, type SettingsValues } from './model';

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function intInRange(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

/**
 * Setzt für fehlende oder ungültige Felder die Vorgabe ein.
 * Ein gelöschter Einstellungs-Datensatz gilt wie ein fehlender (alle Vorgaben).
 */
export function resolveSettings(settings: Settings | null): SettingsValues {
  if (settings === null || settings.deleted) return { ...DEFAULT_SETTINGS };
  const s = settings as Partial<Record<keyof SettingsValues, unknown>>;
  return {
    dailyCapacityMin: intInRange(s.dailyCapacityMin, 0, 1440, DEFAULT_SETTINGS.dailyCapacityMin),
    defaultBlockMin: intInRange(s.defaultBlockMin, 5, 1440, DEFAULT_SETTINGS.defaultBlockMin),
    weekStart: s.weekStart === 1 || s.weekStart === 7 ? s.weekStart : DEFAULT_SETTINGS.weekStart,
    defaultReminderTime:
      typeof s.defaultReminderTime === 'string' && TIME_PATTERN.test(s.defaultReminderTime)
        ? s.defaultReminderTime
        : DEFAULT_SETTINGS.defaultReminderTime,
    plannerStartHour: intInRange(s.plannerStartHour, 0, 23, DEFAULT_SETTINGS.plannerStartHour),
    purgeMonths: intInRange(s.purgeMonths, 1, 120, DEFAULT_SETTINGS.purgeMonths),
  };
}
