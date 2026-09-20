"use client";

import { useEffect, useState } from "react";

import { civilToday } from "@/lib/dates";
import { household } from "@/lib/household-client";
import { getReminderMinutes, REMINDER_PREF_EVENT } from "@/lib/reminder-preferences";

const KEY = "juntos-reminders";
const PROMPT_DISMISS_KEY = "juntos-reminder-prompt-dismissed";
const PROMPT_COOLDOWN = 7 * 24 * 60 * 60 * 1000;

function allowed(): boolean {
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

function readSeen(): Set<string> {
  try {
    const raw = sessionStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set();
  }
}

function remember(id: string) {
  const seen = readSeen();
  seen.add(id);
  sessionStorage.setItem(KEY, JSON.stringify([...seen]));
}

function already(id: string) {
  return readSeen().has(id);
}

function localMealTimestamp(date: string, time: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) return Number.NaN;
  return new Date(year!, month! - 1, day!, hour!, minute!, 0, 0).getTime();
}

export function RemindersHost() {
  const [prompt, setPrompt] = useState(false);
  const [minutes, setMinutes] = useState(15);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinutes(getReminderMinutes());
      const dismissedAt = Number(window.localStorage.getItem(PROMPT_DISMISS_KEY) ?? "0");
      const canPrompt = !Number.isFinite(dismissedAt) || Date.now() - dismissedAt > PROMPT_COOLDOWN;
      if (typeof Notification !== "undefined" && Notification.permission === "default" && canPrompt) setPrompt(true);
    }, 0);
    if (typeof Notification === "undefined") return () => window.clearTimeout(timer);
    const syncPreference = () => setMinutes(getReminderMinutes());
    window.addEventListener(REMINDER_PREF_EVENT, syncPreference);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(REMINDER_PREF_EVENT, syncPreference);
    };
  }, []);

  useEffect(() => {
    if (!allowed()) return;
    let cancelled = false;

    async function tick() {
      if (cancelled || !allowed()) return;
      const today = civilToday();
      try {
        const [agenda, meals] = await Promise.all([
          household.agenda(today, today) as Promise<{
            snapshot?: { occurrences: { occurrenceId: string; startsAt: string; event: { title: string } }[] };
          }>,
          household.meals(today, today) as Promise<Array<{ id: string; title: string; time?: string }>>,
        ]);
        const now = Date.now();
        const windowMs = minutes * 60 * 1000;
        for (const item of agenda.snapshot?.occurrences ?? []) {
          const at = new Date(item.startsAt).getTime();
          if (at - now > 0 && at - now <= windowMs && !already(item.occurrenceId)) {
            new Notification("Juntos", { body: `${item.event.title} em ${minutes} minutos` });
            remember(item.occurrenceId);
          }
        }
        for (const meal of meals) {
          if (!meal.time) continue;
          const at = localMealTimestamp(today, meal.time);
          if (at - now > 0 && at - now <= windowMs && !already(meal.id)) {
            new Notification("Juntos", { body: `${meal.title} em ${minutes} minutos` });
            remember(meal.id);
          }
        }
      } catch {
        /* lembretes não devem interromper o restante do app */
      }
    }

    void tick();
    const timer = window.setInterval(() => void tick(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [minutes, prompt]);

  async function enable() {
    if (typeof Notification === "undefined") return;
    await Notification.requestPermission();
    window.localStorage.removeItem(PROMPT_DISMISS_KEY);
    setPrompt(false);
  }

  function dismiss() {
    window.localStorage.setItem(PROMPT_DISMISS_KEY, String(Date.now()));
    setPrompt(false);
  }

  if (!prompt) return null;

  return (
    <div className="reminder-banner" role="region" aria-label="Ativar lembretes">
      <p>Avisar neste aparelho {minutes} minutos antes dos compromissos e refeições?</p>
      <div className="slot-actions">
        <button type="button" className="identity-action" onClick={() => void enable()}>Sim, avisar</button>
        <button type="button" className="quiet-button" onClick={dismiss}>Agora não</button>
      </div>
    </div>
  );
}
