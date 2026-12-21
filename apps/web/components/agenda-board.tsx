"use client";

import { CalendarCheck2, CopyPlus, MapPin, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { addCivilDays, civilToday, formatDayMonth, formatWeekdayShort, startOfWeek } from "@/lib/dates";
import { household } from "@/lib/household-client";
import { useLiveRefresh } from "@/lib/use-live-refresh";

type Member = { id: string; name: string };
type Occurrence = {
  occurrenceId: string;
  date: string;
  startsAt: string;
  event: {
    id: string;
    title: string;
    time: string;
    date?: string;
    location: string;
    notes?: string;
    durationMinutes?: number;
    version: number;
    assigneeId: string | null;
    recurrence?: { frequency: "weekly"; until: string | null } | null;
  };
};

type Draft = {
  id?: string;
  version?: number;
  title: string;
  date: string;
  time: string;
  location: string;
  notes: string;
  durationMinutes: number;
  assigneeId: string;
  weekly: boolean;
  recurrenceUntil: string;
};

function emptyDraft(today: string): Draft {
  return {
    title: "",
    date: today,
    time: "19:00",
    location: "",
    notes: "",
    durationMinutes: 60,
    assigneeId: "",
    weekly: false,
    recurrenceUntil: "",
  };
}

export function AgendaBoard({ initialDate }: { initialDate?: string }) {
  const today = civilToday();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(initialDate ?? today));
  const [items, setItems] = useState<Occurrence[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(initialDate ?? today));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const weekEnd = addCivilDays(weekStart, 6);
  const conflicts = useMemo(() => {
    const ids = new Set<string>();
    const byDate = new Map<string, Occurrence[]>();
    for (const item of items) byDate.set(item.date, [...(byDate.get(item.date) ?? []), item]);
    for (const dayItems of byDate.values()) {
      const sorted = [...dayItems].sort((a, b) => a.event.time.localeCompare(b.event.time));
      for (let index = 0; index < sorted.length; index += 1) {
        const current = sorted[index]!;
        const [hour, minute] = current.event.time.split(":").map(Number);
        const end = hour! * 60 + minute! + (current.event.durationMinutes ?? 60);
        for (let nextIndex = index + 1; nextIndex < sorted.length; nextIndex += 1) {
          const next = sorted[nextIndex]!;
          const [nextHour, nextMinute] = next.event.time.split(":").map(Number);
          const nextStart = nextHour! * 60 + nextMinute!;
          if (nextStart >= end) break;
          ids.add(current.occurrenceId);
          ids.add(next.occurrenceId);
        }
      }
    }
    return ids;
  }, [items]);

  const currentRequest = useRef(0);
  const load = useCallback(async (silent = false) => {
    const request = ++currentRequest.current;
    if (!silent) setLoading(true);
    try {
      const result = (await household.agenda(weekStart, weekEnd)) as {
        snapshot?: { occurrences: Occurrence[]; members: Member[] };
      };
      if (request !== currentRequest.current) return;
      setItems(result.snapshot?.occurrences ?? []);
      setMembers(result.snapshot?.members ?? []);
      setError("");
    } catch {
      if (request === currentRequest.current) setError("Não foi possível abrir a agenda.");
    } finally {
      if (request === currentRequest.current) setLoading(false);
    }
  }, [weekStart, weekEnd]);

  const refreshSilently = useCallback(() => { void load(true); }, [load]);
  useLiveRefresh(refreshSilently);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => { currentRequest.current++; window.clearTimeout(timer); };
  }, [load]);

  function switchWeek(next: string) {
    if (next === weekStart) return;
    setItems([]);
    setWeekStart(next);
    if (!draft.id && !draft.title && !draft.notes && !draft.location) {
      setDraft({ ...draft, date: next === startOfWeek(today) ? today : next });
    }
  }

  function eventPayload(current: Draft) {
    return {
      title: current.title.trim(),
      date: current.date,
      time: current.time,
      durationMinutes: current.durationMinutes || 60,
      location: current.location.trim(),
      notes: current.notes.trim(),
      assigneeId: current.assigneeId || null,
      recurrence: current.weekly ? { frequency: "weekly", until: current.recurrenceUntil || null } : null,
    };
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      if (draft.id && draft.version) {
        await household.updateAgenda(draft.id, draft.version, eventPayload(draft));
      } else {
        await household.createAgenda(eventPayload(draft));
      }
      setDraft(emptyDraft(draft.date));
      const savedWeek = startOfWeek(draft.date);
      if (savedWeek === weekStart) await load();
      else setWeekStart(savedWeek);
    } catch {
      setError("Não deu para salvar o compromisso.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: Occurrence) {
    if (!window.confirm(`Apagar “${item.event.title}”? Esta ação não pode ser desfeita.`)) return;
    setDeletingId(item.event.id);
    setError("");
    try {
      await household.deleteAgenda(item.event.id, item.event.version);
      if (draft.id === item.event.id) setDraft(emptyDraft(today));
      await load();
    } catch {
      setError("Não deu para apagar.");
    } finally {
      setDeletingId(null);
    }
  }

  function edit(item: Occurrence) {
    setDraft({
      id: item.event.id,
      version: item.event.version,
      title: item.event.title,
      date: item.date,
      time: item.event.time,
      location: item.event.location,
      notes: item.event.notes ?? "",
      durationMinutes: item.event.durationMinutes ?? 60,
      assigneeId: item.event.assigneeId ?? "",
      weekly: item.event.recurrence?.frequency === "weekly",
      recurrenceUntil: item.event.recurrence?.until ?? "",
    });
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  function duplicate(item: Occurrence) {
    setDraft({
      title: item.event.title,
      date: item.date,
      time: item.event.time,
      location: item.event.location,
      notes: item.event.notes ?? "",
      durationMinutes: item.event.durationMinutes ?? 60,
      assigneeId: item.event.assigneeId ?? "",
      weekly: false,
      recurrenceUntil: "",
    });
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  return (
    <section className="collection-view" aria-labelledby="agenda-title">
      <header className="collection-heading">
        <div>
          <p className="eyebrow">Próximos dias</p>
          <h1 id="agenda-title">Agenda da semana</h1>
          <p>Criar, editar, repetir toda semana e dizer quem vai.</p>
        </div>
        <span className="collection-count">
          <CalendarCheck2 size={16} aria-hidden="true" />
          {items.length} compromissos
        </span>
      </header>

      <div className="toolbar">
        <div className="day-controls" aria-label="Semana">
          <button type="button" aria-label="Semana anterior" disabled={saving || !!deletingId} onClick={() => switchWeek(addCivilDays(weekStart, -7))}>‹</button>
          <button type="button" aria-label="Voltar para esta semana" disabled={saving || !!deletingId} onClick={() => switchWeek(startOfWeek(today))}>Esta semana</button>
          <button type="button" aria-label="Próxima semana" disabled={saving || !!deletingId} onClick={() => switchWeek(addCivilDays(weekStart, 7))}>›</button>
        </div>
        <p className="toolbar-label">{formatDayMonth(weekStart)} — {formatDayMonth(weekEnd)}</p>
      </div>
      {error ? <p role="alert">{error}</p> : null}

      <form ref={formRef} className="identity-form" onSubmit={(event) => void save(event)}>
        <label htmlFor="event-title">{draft.id ? "Editar compromisso" : "Novo compromisso"}</label>
        <input id="event-title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} required />
        <label htmlFor="event-date">Dia</label>
        <input id="event-date" type="date" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} required />
        <label htmlFor="event-time">Hora</label>
        <input id="event-time" type="time" value={draft.time} onChange={(event) => setDraft({ ...draft, time: event.target.value })} required />
        <label htmlFor="event-duration">Duração (min)</label>
        <input
          id="event-duration"
          type="number"
          min={15}
          max={480}
          step={15}
          value={draft.durationMinutes}
          onChange={(event) => setDraft({ ...draft, durationMinutes: Number(event.target.value) || 60 })}
        />
        <label htmlFor="event-place">Onde</label>
        <input id="event-place" value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} />
        <label htmlFor="event-notes">Observações</label>
        <textarea
          id="event-notes"
          value={draft.notes}
          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
          placeholder="Detalhes, lembretes ou informações importantes"
          rows={3}
        />
        <label htmlFor="event-who">Quem vai</label>
        <select id="event-who" value={draft.assigneeId} onChange={(event) => setDraft({ ...draft, assigneeId: event.target.value })}>
          <option value="">Ambos</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>{member.name}</option>
          ))}
        </select>
        <label className="check-inline">
          <input
            type="checkbox"
            checked={draft.weekly}
            onChange={(event) => setDraft({ ...draft, weekly: event.target.checked, recurrenceUntil: event.target.checked ? draft.recurrenceUntil : "" })}
          />
          Repetir toda semana
        </label>
        {draft.weekly ? (
          <>
            <label htmlFor="event-repeat-until">Repetir até (opcional)</label>
            <input
              id="event-repeat-until"
              type="date"
              min={draft.date}
              value={draft.recurrenceUntil}
              onChange={(event) => setDraft({ ...draft, recurrenceUntil: event.target.value })}
            />
          </>
        ) : null}
        <div className="form-actions">
          <button className="identity-action" type="submit" disabled={saving}>
            {saving ? "Salvando…" : draft.id ? "Salvar" : "Adicionar"}
          </button>
          {draft.id ? (
            <button className="quiet-button" type="button" onClick={() => setDraft(emptyDraft(today))}>Cancelar</button>
          ) : null}
        </div>
      </form>

      {loading ? <p className="inline-feedback" role="status">Carregando compromissos…</p> : null}
      {!loading && items.length === 0 ? (
        <div className="empty-collection">
          <h2>Nenhum compromisso nesta semana</h2>
          <p>Use o formulário acima para combinar o primeiro compromisso de vocês.</p>
        </div>
      ) : null}

      <ol className="agenda-list" aria-label="Compromissos da semana">
        {items.map((item) => (
          <li className="agenda-row" key={item.occurrenceId}>
            <div className="agenda-date">
              <strong>{formatWeekdayShort(item.date)}</strong>
              <span>{formatDayMonth(item.date)}</span>
            </div>
            <time dateTime={item.startsAt}>{item.event.time}</time>
            <div className="agenda-copy">
              <h2>{item.event.title}</h2>
              <p>
                <span>
                  <UsersRound size={14} aria-hidden="true" />
                  {item.event.assigneeId
                    ? members.find((member) => member.id === item.event.assigneeId)?.name ?? "Alguém"
                    : "Ambos"}
                </span>
                {item.event.location ? (
                  <span>
                    <MapPin size={14} aria-hidden="true" /> {item.event.location}
                  </span>
                ) : null}
                {item.event.recurrence?.frequency === "weekly" ? (
                  <span>Toda semana{item.event.recurrence.until ? ` até ${formatDayMonth(item.event.recurrence.until)}` : ""}</span>
                ) : null}
                {conflicts.has(item.occurrenceId) ? <span className="conflict-badge">Conflito de horário</span> : null}
              </p>
              <div className="slot-actions">
                <button type="button" className="quiet-button" onClick={() => edit(item)}>Editar</button>
                <button type="button" className="quiet-button" onClick={() => duplicate(item)}>
                  <CopyPlus size={14} aria-hidden="true" /> Duplicar
                </button>
                <button type="button" className="quiet-button" disabled={deletingId === item.event.id} onClick={() => void remove(item)}>
                  {deletingId === item.event.id ? "Apagando…" : "Apagar"}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
