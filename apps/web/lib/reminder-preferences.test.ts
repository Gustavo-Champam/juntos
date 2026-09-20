import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getReminderMinutes,
  REMINDER_PREF_EVENT,
  REMINDER_PREF_KEY,
  setReminderMinutes,
} from "./reminder-preferences";

describe("reminder preferences", () => {
  beforeEach(() => window.localStorage.clear());

  it("defaults to fifteen minutes", () => {
    expect(getReminderMinutes()).toBe(15);
  });

  it("persists only supported values", () => {
    setReminderMinutes(30);
    expect(getReminderMinutes()).toBe(30);
    setReminderMinutes(999);
    expect(getReminderMinutes()).toBe(15);
  });

  it("broadcasts changes in the current tab", () => {
    const listener = vi.fn();
    window.addEventListener(REMINDER_PREF_EVENT, listener);
    setReminderMinutes(60);
    expect(window.localStorage.getItem(REMINDER_PREF_KEY)).toBe("60");
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(REMINDER_PREF_EVENT, listener);
  });
});
