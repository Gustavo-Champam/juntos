export const REMINDER_PREF_KEY = "juntos-reminder-minutes";
export const REMINDER_PREF_EVENT = "juntos:reminder-pref";
export const REMINDER_OPTIONS = [10, 15, 30, 60] as const;

export function getReminderMinutes(): number {
  if (typeof window === "undefined") return 15;
  const value = Number(window.localStorage.getItem(REMINDER_PREF_KEY));
  return REMINDER_OPTIONS.includes(value as (typeof REMINDER_OPTIONS)[number]) ? value : 15;
}

export function setReminderMinutes(minutes: number) {
  if (typeof window === "undefined") return;
  const safe = REMINDER_OPTIONS.includes(minutes as (typeof REMINDER_OPTIONS)[number]) ? minutes : 15;
  window.localStorage.setItem(REMINDER_PREF_KEY, String(safe));
  window.dispatchEvent(new CustomEvent(REMINDER_PREF_EVENT, { detail: safe }));
}
