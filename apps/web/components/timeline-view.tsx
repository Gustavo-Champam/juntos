"use client";

import {
  BriefcaseBusiness,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coffee,
  CookingPot,
  MapPin,
  Plus,
  Salad,
  Sparkles,
  UsersRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { buildTimeline } from "@/features/timeline/build-timeline";
import type {
  CalendarEvent,
  MealType,
  PlannedMeal,
  TimelineItem,
} from "@/features/timeline/types";
import { addCivilDays, formatWeekdayShort, startOfWeek } from "@/lib/dates";
import { loadDay } from "@/lib/day-load";
import { useLiveRefresh } from "@/lib/use-live-refresh";

type TimelineViewProps = {
  initialDate: string;
  events: readonly CalendarEvent[];
  meals: readonly PlannedMeal[];
};

const mealLabels: Record<MealType, string> = {
  breakfast: "Café da manhã",
  lunch: "Almoço",
  dinner: "Jantar",
};

const mealIcons = {
  breakfast: Coffee,
  lunch: Salad,
  dinner: CookingPot,
} as const;

function formatDateTitle(date: string): string {
  const formatted = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${date}T12:00:00`));

  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

function formatTime(startsAt: string): string {
  return startsAt.slice(11, 16);
}

function TimelineMeta({ item }: Readonly<{ item: TimelineItem }>) {
  if (item.kind === "meal") {
    return (
      <div className="timeline-meta">
        {item.prepMinutes ? (
          <span>{item.prepMinutes} min de preparo</span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="timeline-meta">
      <span>
        <UsersRound size={14} aria-hidden="true" /> {item.owner}
      </span>
      {item.location ? (
        <span>
          <MapPin size={14} aria-hidden="true" /> {item.location}
        </span>
      ) : null}
    </div>
  );
}

function TimelineIcon({ item }: Readonly<{ item: TimelineItem }>) {
  if (item.kind === "event") {
    return <BriefcaseBusiness size={19} strokeWidth={1.8} aria-hidden="true" />;
  }

  const Icon = mealIcons[item.mealType];
  return <Icon size={19} strokeWidth={1.8} aria-hidden="true" />;
}

export function TimelineView({
  initialDate,
  events: seedEvents,
  meals: seedMeals,
}: Readonly<TimelineViewProps>) {
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [adding, setAdding] = useState(false);
  const [events, setEvents] = useState(seedEvents);
  const [meals, setMeals] = useState(seedMeals);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const requestId = useRef(0);
  const [reloadKey, setReloadKey] = useState(0);
  const addDialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const id = ++requestId.current;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError("");
      void loadDay(selectedDate)
      .then((day) => {
        if (id === requestId.current) {
          setEvents(day.events);
          setMeals(day.meals);
        }
      })
      .catch(() => {
        if (id === requestId.current) {
          if (selectedDate === initialDate) {
            setEvents(seedEvents);
            setMeals(seedMeals);
          } else {
            setEvents([]);
            setMeals([]);
          }
          setLoadError("Não foi possível atualizar este dia. Confira sua conexão e tente novamente.");
        }
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
    }, 0);
    return () => {
      requestId.current++;
      window.clearTimeout(timer);
    };
  }, [selectedDate, initialDate, seedEvents, seedMeals, reloadKey]);

  const refreshSilently = useCallback(() => {
    if (loading) return;
    const id = ++requestId.current;
    void loadDay(selectedDate).then((day) => {
      if (id !== requestId.current) return;
      setLoadError("");
      setEvents(day.events);
      setMeals(day.meals);
    }).catch(() => undefined);
  }, [selectedDate, loading]);
  useLiveRefresh(refreshSilently);
  useEffect(() => {
    if (!adding) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => addDialogRef.current?.querySelector<HTMLElement>("button, a")?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setAdding(false); return; }
      if (event.key !== "Tab" || !addDialogRef.current) return;
      const focusable = [...addDialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previousFocus?.focus();
    };
  }, [adding]);

  const timeline = useMemo(
    () => buildTimeline({ date: selectedDate, events, meals }),
    [events, meals, selectedDate],
  );

  const monday = startOfWeek(selectedDate);
  const eventCount = timeline.filter((item) => item.kind === "event").length;
  const mealCount = timeline.length - eventCount;

  return (
    <section className="day-view" aria-labelledby="day-title" aria-busy={loading}>
      <div className="day-heading">
        <div>
          <p className="eyebrow">A rotina de vocês</p>
          <h1 id="day-title" aria-live="polite">
            {formatDateTitle(selectedDate)}
          </h1>
          <p className="day-subtitle">
            {eventCount} {eventCount === 1 ? "compromisso" : "compromissos"} · {mealCount} {mealCount === 1 ? "refeição" : "refeições"}
          </p>
        </div>

        <div className="day-controls" aria-label="Escolher dia">
          <button
            type="button"
            aria-label="Dia anterior"
            onClick={() => setSelectedDate((date) => addCivilDays(date, -1))}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setSelectedDate(initialDate)}>
            Hoje
          </button>
          <button
            type="button"
            aria-label="Próximo dia"
            onClick={() => setSelectedDate((date) => addCivilDays(date, 1))}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="routine-week" role="group" aria-label="Dias da semana">
        {Array.from({ length: 7 }, (_, index) => {
          const date = addCivilDays(monday, index);
          return (
            <button
              key={date}
              type="button"
              aria-label={formatDateTitle(date)}
              aria-current={date === initialDate ? "date" : undefined}
              aria-pressed={selectedDate === date}
              onClick={() => setSelectedDate(date)}
            >
              <span>{formatWeekdayShort(date)}</span>
              <strong>{Number(date.slice(-2))}</strong>
            </button>
          );
        })}
      </div>

      {loadError ? (
        <div className="inline-feedback inline-feedback--error" role="alert">
          <span>{loadError}</span>
          <button type="button" className="quiet-button" onClick={() => setReloadKey((value) => value + 1)}>
            Tentar novamente
          </button>
        </div>
      ) : loading ? (
        <p className="inline-feedback" role="status">Atualizando a rotina…</p>
      ) : null}

      {timeline.length > 0 ? (
        <ol className="timeline-list" aria-label="Rotina do dia">
          {timeline.map((item) => (
            <li className={`timeline-row timeline-row--${item.kind}`} key={item.id}>
              <time className="timeline-time" dateTime={item.startsAt}>
                {formatTime(item.startsAt)}
              </time>
              <span className="timeline-rail" aria-hidden="true">
                <span className="timeline-dot">
                  <TimelineIcon item={item} />
                </span>
              </span>
              <article className="timeline-card">
                <div className="timeline-card-topline">
                  <span className="timeline-kind">
                    {item.kind === "meal" ? mealLabels[item.mealType] : "Compromisso"}
                  </span>
                  {item.kind === "meal" && item.quick ? (
                    <span className="quick-badge">
                      <Sparkles size={13} aria-hidden="true" /> Rápida
                    </span>
                  ) : null}
                </div>
                <h2>{item.title}</h2>
                <TimelineMeta item={item} />
              </article>
            </li>
          ))}
        </ol>
      ) : loading || loadError ? null : (
        <div className="empty-day">
          <span aria-hidden="true">
            <Clock3 size={22} />
          </span>
          <div>
            <h2>Dia livre por enquanto</h2>
            <p>Quando vocês adicionarem algo, ele aparece aqui na hora certa.</p>
          </div>
        </div>
      )}

      <button className="add-button" type="button" aria-label="Adicionar à rotina" onClick={() => setAdding(true)}>
        <Plus size={20} aria-hidden="true" />
        <span>Adicionar</span>
      </button>
      {adding ? (
        <div className="sheet-backdrop" role="presentation" onClick={() => setAdding(false)}>
          <section ref={addDialogRef} className="editor-sheet sheet-card" role="dialog" aria-modal="true" aria-labelledby="add-title" onClick={(event) => event.stopPropagation()}>
            <button className="sheet-close" type="button" aria-label="Fechar" onClick={() => setAdding(false)}><X size={18} aria-hidden="true" /></button>
            <h2 id="add-title">O que vocês querem acrescentar?</h2>
            <p className="picker-lead">{formatDateTitle(selectedDate)}</p>
            <div className="add-choices">
              <Link className="identity-action" href="/pedir">Pedir à IA</Link>
              <Link className="quiet-button" href={`/agenda?dia=${selectedDate}`}>Compromisso na agenda</Link>
              <Link className="quiet-button" href={`/comidas?dia=${selectedDate}#dia-${selectedDate}`}>Refeição no cardápio</Link>
              <button className="quiet-button" type="button" onClick={() => setAdding(false)}>Agora não</button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
