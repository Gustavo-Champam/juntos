"use client";

import { Clock3, CookingPot, Copy, Sparkles, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { addCivilDays, civilToday, formatDayMonth, formatWeekdayShort, startOfWeek } from "@/lib/dates";
import { household } from "@/lib/household-client";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { MEAL_LABELS, MEAL_SHORT, RECIPES, recipesFor, type Recipe } from "@/lib/recipes";
import { foldName, type RecipeSuggestion } from "@/lib/recipe-suggest";
import type { MealType } from "@/lib/household-types";

type PlannedMeal = {
  id: string;
  date: string;
  mealType: MealType;
  recipeId: string | null;
  title: string;
  prepMinutes: number;
  quick: boolean;
  time?: string;
};

const SLOTS: MealType[] = ["breakfast", "lunch", "dinner"];

export function MealsPlanner({ initialDate }: { initialDate?: string }) {
  const today = civilToday();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(initialDate ?? today));
  return (
    <MealWeek key={weekStart} weekStart={weekStart} initialDate={initialDate}
      today={today} setWeekStart={setWeekStart} />
  );
}

function MealWeek({ weekStart, initialDate, today, setWeekStart }: {
  weekStart: string;
  initialDate?: string;
  today: string;
  setWeekStart: (date: string) => void;
}) {
  const [ready, setReady] = useState(false);
  const [meals, setMeals] = useState<PlannedMeal[]>([]);
  useEffect(() => {
    if (initialDate) document.getElementById(`dia-${initialDate}`)?.scrollIntoView?.({ block: "start" });
  }, [initialDate]);

  const [picking, setPicking] = useState<{ date: string; mealType: MealType } | null>(null);
  const [error, setError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [weekBusy, setWeekBusy] = useState(false);
  const [prefs, setPrefs] = useState({ breakfast: "07:15", lunch: "12:30", dinner: "19:00" });
  const weekEnd = addCivilDays(weekStart, 6);
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addCivilDays(weekStart, index)), [weekStart]);

  const load = useCallback(async () => {
    try {
      const data = await household.meals(weekStart, weekEnd);
      if (!Array.isArray(data)) throw new Error("invalid_meals");
      setMeals(data as PlannedMeal[]);
      setReady(true);
      setError("");
    } catch {
      setError("Não foi possível carregar o cardápio.");
    }
  }, [weekStart, weekEnd]);

  const refreshSilently = useCallback(() => { void load(); }, [load]);
  useLiveRefresh(refreshSilently);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    void household.prefs().then((data) => setPrefs(data as typeof prefs)).catch(() => undefined);
  }, []);

  const bySlot = useMemo(() => {
    const map = new Map<string, PlannedMeal>();
    for (const meal of meals) map.set(`${meal.date}:${meal.mealType}`, meal);
    return map;
  }, [meals]);

  async function saveRecipe(date: string, mealType: MealType, recipe: Recipe, time?: string) {
    await household.saveMeal({ date, mealType, recipeId: recipe.id, weekStart, time: time || prefs[mealType] });
    setPicking(null);
    await load();
  }

  async function saveCustom(date: string, mealType: MealType, title: string, time?: string) {
    await household.saveMeal({ date, mealType, title, weekStart, time: time || prefs[mealType] });
    setPicking(null);
    await load();
  }

  async function saveTime(date: string, mealType: MealType, meal: PlannedMeal, time: string) {
    await household.saveMeal({
      date,
      mealType,
      recipeId: meal.recipeId,
      title: meal.title,
      weekStart,
      time,
    });
    await load();
  }

  function persistPrefs(next: typeof prefs) {
    setPrefs(next);
    setError("");
    void household.savePrefs(next).catch(() => setError("Não foi possível salvar os horários padrão."));
  }

  async function clear(date: string, mealType: MealType) {
    try {
      await household.clearMeal({ date, mealType, weekStart });
      await load();
    } catch {
      setError("Não deu para limpar essa refeição.");
    }
  }

  async function copyPreviousWeek() {
    if (weekBusy) return;
    setWeekBusy(true);
    setError("");
    try {
      const previousStart = addCivilDays(weekStart, -7);
      const previousEnd = addCivilDays(previousStart, 6);
      const previous = (await household.meals(previousStart, previousEnd)) as PlannedMeal[];
      const occupied = new Set(meals.map((meal) => `${meal.date}:${meal.mealType}`));
      let copied = 0;
      for (const meal of previous) {
        const targetDate = addCivilDays(meal.date, 7);
        if (occupied.has(`${targetDate}:${meal.mealType}`)) continue;
        await household.saveMeal({
          date: targetDate,
          mealType: meal.mealType,
          recipeId: meal.recipeId,
          title: meal.title,
          weekStart,
          time: meal.time ?? prefs[meal.mealType],
        });
        occupied.add(`${targetDate}:${meal.mealType}`);
        copied += 1;
      }
      if (!copied) return setError(previous.length ? "A semana atual já está preenchida nesses horários." : "A semana anterior não tem refeições para copiar.");
      await load();
    } catch {
      setError("Não foi possível copiar a semana anterior.");
    } finally {
      setWeekBusy(false);
    }
  }

  async function clearWeek() {
    if (!meals.length || weekBusy || !window.confirm("Limpar todas as refeições desta semana?")) return;
    setWeekBusy(true);
    setError("");
    try {
      for (const meal of meals) await household.clearMeal({ date: meal.date, mealType: meal.mealType, weekStart });
      await load();
    } catch {
      setError("Não foi possível limpar o cardápio da semana.");
    } finally {
      setWeekBusy(false);
    }
  }

  async function fillWeekWithAi() {
    setAiBusy(true);
    setError("");
    try {
      const result = (await household.ai(
        weekStart,
        "Monte o cardápio da semana: café, almoço e jantar, refeições brasileiras simples.",
      )) as { ok: boolean; suggestions?: RecipeSuggestion[]; error?: string };
      if (!result.ok || !result.suggestions?.length) {
        setError(result.error ?? "A IA não devolveu receitas. Escolham na lista.");
        return;
      }
      const used = new Set(meals.map((meal) => `${meal.date}:${meal.mealType}`));
      for (const suggestion of result.suggestions) {
        const recipe = RECIPES.find((item) => item.id === suggestion.id);
        if (!recipe) continue;
        const date = days.find((day) => !used.has(`${day}:${recipe.mealType}`));
        if (!date) continue;
        used.add(`${date}:${recipe.mealType}`);
        await household.saveMeal({ date, mealType: recipe.mealType, recipeId: recipe.id, weekStart });
      }
      await load();
    } catch {
      setError("A IA gratuita não respondeu agora. Vocês ainda podem escolher na mão.");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <section className="collection-view collection-view--wide" aria-labelledby="meals-title">
      <header className="collection-heading">
        <div>
          <p className="eyebrow">Planejamento leve</p>
          <h1 id="meals-title">Cardápio da semana</h1>
          <p>Toquem no horário, escolham a receita ou escrevam a de vocês. A lista de compras se monta sozinha.</p>
        </div>
        <span className="collection-count">
          <CookingPot size={16} aria-hidden="true" />
          {meals.length} refeições combinadas
        </span>
      </header>

      <div className="toolbar">
        <div className="day-controls" aria-label="Semana">
          <button type="button" disabled={aiBusy || weekBusy} aria-label="Semana anterior" onClick={() => setWeekStart(addCivilDays(weekStart, -7))}>‹</button>
          <button type="button" disabled={aiBusy || weekBusy} aria-label="Voltar para esta semana" onClick={() => setWeekStart(startOfWeek(today))}>Esta semana</button>
          <button type="button" disabled={aiBusy || weekBusy} aria-label="Próxima semana" onClick={() => setWeekStart(addCivilDays(weekStart, 7))}>›</button>
        </div>
        <p className="toolbar-label">
          {formatDayMonth(weekStart)} — {formatDayMonth(weekEnd)}
        </p>
      </div>

      <form
        className="times-row"
        aria-label="Horários das refeições"
        onSubmit={(event) => {
          event.preventDefault();
          persistPrefs(prefs);
        }}
      >
        {SLOTS.map((slot) => (
          <label key={slot} htmlFor={`time-${slot}`}>
            {MEAL_SHORT[slot]}
            <input
              id={`time-${slot}`}
              type="time"
              value={prefs[slot]}
              onChange={(event) => persistPrefs({ ...prefs, [slot]: event.target.value })}
            />
          </label>
        ))}
      </form>

      <div className="meals-toolbar">
        <div className="week-actions" aria-label="Ações do cardápio">
          <button className="identity-action" type="button" onClick={() => void fillWeekWithAi()} disabled={!ready || aiBusy || weekBusy}>
            <Sparkles size={16} aria-hidden="true" />
            {aiBusy ? "Montando…" : "Sugerir com IA"}
          </button>
          <button className="quiet-button" type="button" onClick={() => void copyPreviousWeek()} disabled={!ready || aiBusy || weekBusy}>
            <Copy size={15} aria-hidden="true" /> Copiar semana anterior
          </button>
          <button className="quiet-button" type="button" onClick={() => void clearWeek()} disabled={!ready || aiBusy || weekBusy || meals.length === 0}>
            <Trash2 size={15} aria-hidden="true" /> Limpar semana
          </button>
        </div>
        <p>A IA preenche apenas espaços vazios; copiar a semana anterior também preserva o que vocês já montaram.</p>
      </div>
      {error ? <p role="alert">{error}</p> : null}

      <ul className="meal-week" aria-label="Refeições da semana">
        {days.map((date) => (
          <li className="meal-day" key={date} id={`dia-${date}`} data-selected={date === initialDate}>
            <div className="meal-day-label">
              <strong>{formatWeekdayShort(date)}</strong>
              <span>{formatDayMonth(date)}</span>
            </div>
            {SLOTS.map((mealType) => {
              const meal = bySlot.get(`${date}:${mealType}`);
              return (
                <div className="meal-slot" key={mealType}>
                  <span className="meal-label">{MEAL_SHORT[mealType]}</span>
                  {meal ? (
                    <>
                      <strong>{meal.title}</strong>
                      <label className="slot-time">
                        Horário
                        <input
                          type="time"
                          aria-label={`Horário do ${MEAL_LABELS[mealType].toLowerCase()}`}
                          value={meal.time ?? prefs[mealType]}
                          onChange={(event) =>
                            void saveTime(date, mealType, meal, event.target.value).catch(() =>
                              setError("Não deu para salvar o horário."),
                            )
                          }
                        />
                      </label>
                      <small>
                        {meal.quick ? (
                          <>
                            <Clock3 size={12} aria-hidden="true" /> Rápida · {meal.prepMinutes} min
                          </>
                        ) : (
                          <>{meal.prepMinutes} min</>
                        )}
                      </small>
                      <div className="slot-actions">
                        <button type="button" className="quiet-button" onClick={() => setPicking({ date, mealType })}>
                          Trocar
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          aria-label={`Limpar ${MEAL_LABELS[mealType]}`}
                          onClick={() => void clear(date, mealType)}
                        >
                          Limpar
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="ghost-slot"
                      onClick={() => setPicking({ date, mealType })}
                    >
                      Escolher {MEAL_SHORT[mealType].toLowerCase()}
                    </button>
                  )}
                </div>
              );
            })}
          </li>
        ))}
      </ul>

      {picking ? (
        <MealPicker
          date={picking.date}
          mealType={picking.mealType}
          weekStart={weekStart}
          defaultTime={prefs[picking.mealType]}
          onPick={(recipe, time) => void saveRecipe(picking.date, picking.mealType, recipe, time).catch(() => setError("Não deu para salvar essa refeição."))}
          onCustom={(title, time) => void saveCustom(picking.date, picking.mealType, title, time).catch(() => setError("Não deu para salvar essa refeição."))}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </section>
  );
}

function MealPicker({
  date,
  mealType,
  weekStart,
  defaultTime,
  onPick,
  onCustom,
  onClose,
}: {
  date: string;
  mealType: MealType;
  weekStart: string;
  defaultTime: string;
  onPick: (recipe: Recipe, time: string) => void;
  onCustom: (title: string, time: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [maxMinutes, setMaxMinutes] = useState<number | undefined>(undefined);
  const [custom, setCustom] = useState("");
  const [time, setTime] = useState(defaultTime);
  const [ai, setAi] = useState<RecipeSuggestion[]>([]);
  const [aiError, setAiError] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);

  const recipes = useMemo(() => {
    const needle = foldName(search);
    return recipesFor(mealType, maxMinutes).filter((recipe) => {
      if (!needle) return true;
      const haystack = foldName(`${recipe.title} ${recipe.ingredients.map((item) => item.name).join(" ")}`);
      return haystack.includes(needle);
    });
  }, [mealType, maxMinutes, search]);

  async function askAi() {
    setAiBusy(true);
    setAiError("");
    try {
      const result = (await household.ai(
        weekStart,
        `Sugira ${MEAL_LABELS[mealType].toLowerCase()} para ${formatWeekdayShort(date)}.`,
      )) as { ok: boolean; suggestions?: RecipeSuggestion[]; error?: string };
      const matched = (result.suggestions ?? []).filter((item) => item.mealType === mealType);
      if (!result.ok) setAiError(result.error ?? "A IA não respondeu.");
      else setAi(matched.length ? matched : result.suggestions ?? []);
    } catch {
      setAiError("A IA gratuita não respondeu agora.");
    } finally {
      setAiBusy(false);
    }
  }

  function submitCustom(event: FormEvent) {
    event.preventDefault();
    if (custom.trim()) onCustom(custom.trim(), time);
  }

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => dialogRef.current?.querySelector<HTMLElement>("input, button")?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )].filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <section
        ref={dialogRef}
        className="editor-sheet sheet-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="sheet-close" type="button" aria-label="Fechar seletor de refeição" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
        <p className="eyebrow">{formatWeekdayShort(date)} · {MEAL_LABELS[mealType]}</p>
        <h2 id="picker-title">Escolher refeição</h2>
        <p className="picker-lead">Catálogo completo, busca, receita escrita na mão e sugestão da IA.</p>

        <label className="picker-search" htmlFor="meal-time">Horário</label>
        <input id="meal-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />

        <label className="picker-search" htmlFor="recipe-search">Buscar receita</label>
        <input
          id="recipe-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Ex.: frango, banana, sopa"
        />

        <div className="chip-row" role="group" aria-label="Filtro de tempo">
          <button type="button" className={!maxMinutes ? "is-active" : undefined} onClick={() => setMaxMinutes(undefined)}>
            Todas
          </button>
          <button type="button" className={maxMinutes === 15 ? "is-active" : undefined} onClick={() => setMaxMinutes(15)}>
            Até 15 min
          </button>
          <button type="button" className={maxMinutes === 20 ? "is-active" : undefined} onClick={() => setMaxMinutes(20)}>
            Até 20 min
          </button>
        </div>

        <button className="quiet-button ai-inline" type="button" onClick={() => void askAi()} disabled={aiBusy}>
          <Sparkles size={14} aria-hidden="true" />
          {aiBusy ? "Consultando a IA…" : "Pedir sugestão da IA neste horário"}
        </button>
        {aiError ? <p role="alert">{aiError}</p> : null}

        {ai.length > 0 ? (
          <>
            <h3 className="picker-section">Sugestões da IA</h3>
            <ul className="recipe-list">
              {ai.map((item) => {
                const recipe = RECIPES.find((entry) => entry.id === item.id);
                return (
                  <li key={`ai-${item.id}`}>
                    <button type="button" onClick={() => recipe && onPick(recipe, time)}>
                      <strong>{item.title}</strong>
                      <span>
                        {item.prepMinutes} min{item.quick ? " · rápida" : ""}
                        {item.reason ? ` · ${item.reason}` : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}

        <h3 className="picker-section">Todas as receitas</h3>
        <ul className="recipe-list" aria-label="Catálogo de receitas">
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <button type="button" onClick={() => onPick(recipe, time)}>
                <strong>{recipe.title}</strong>
                <span>
                  {recipe.prepMinutes} min{recipe.quick ? " · rápida" : ""} · {recipe.ingredients.map((item) => item.name).slice(0, 3).join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {recipes.length === 0 ? <p>Nenhuma receita com esse filtro. Limpe a busca ou escrevam a de vocês abaixo.</p> : null}

        <form className="identity-form" onSubmit={submitCustom}>
          <label htmlFor="custom-meal">Ou escrever na mão</label>
          <input
            id="custom-meal"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            placeholder="Ex.: resto do almoço, marmita"
          />
          <div className="form-actions">
            <button className="identity-action" type="submit">
              Usar esta refeição
            </button>
            <button className="quiet-button" type="button" onClick={onClose}>
              Fechar
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
