"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";

import {
  getReminderMinutes,
  REMINDER_OPTIONS,
  setReminderMinutes,
} from "@/lib/reminder-preferences";

export function ReminderSettings() {
  const [minutes, setMinutes] = useState(15);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMinutes(getReminderMinutes());
      setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function requestPermission() {
    if (typeof Notification === "undefined") return;
    setPermission(await Notification.requestPermission());
  }

  return (
    <section className="preferences-section" aria-labelledby="reminder-settings-title">
      <div>
        <p className="eyebrow">Lembretes</p>
        <h2 id="reminder-settings-title">Avisos deste aparelho</h2>
        <p>Escolha com quanta antecedência este navegador deve avisar sobre agenda e refeições.</p>
      </div>
      <div className="preference-control">
        <BellRing size={18} aria-hidden="true" />
        <label htmlFor="reminder-minutes">Avisar antes</label>
        <select
          id="reminder-minutes"
          value={minutes}
          onChange={(event) => {
            const next = Number(event.target.value);
            setMinutes(next);
            setReminderMinutes(next);
          }}
        >
          {REMINDER_OPTIONS.map((option) => (
            <option key={option} value={option}>{option} minutos</option>
          ))}
        </select>
      </div>
      {permission === "default" ? (
        <button type="button" className="quiet-button" onClick={() => void requestPermission()}>
          Ativar notificações
        </button>
      ) : null}
      {permission === "denied" ? (
        <p className="inline-feedback">As notificações estão bloqueadas no navegador. Libere nas permissões do site para receber os avisos.</p>
      ) : null}
      {permission === "unsupported" ? (
        <p className="inline-feedback">Este navegador não oferece notificações locais.</p>
      ) : null}
      {permission === "granted" ? (
        <p className="inline-feedback inline-feedback--success">Notificações ativas neste aparelho.</p>
      ) : null}
    </section>
  );
}
