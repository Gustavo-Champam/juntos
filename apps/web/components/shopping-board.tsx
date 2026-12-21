"use client";

import { Clock3, Copy, Search, ShoppingBasket, Sparkles } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";

import { addCivilDays, civilToday, formatDayMonth, startOfWeek } from "@/lib/dates";
import { household } from "@/lib/household-client";
import { useLiveRefresh } from "@/lib/use-live-refresh";
import { CATEGORY_LABELS, MEAL_SHORT } from "@/lib/recipes";
import type { IngredientCategory, MealType } from "@/lib/household-types";
import { foldName, type RecipeSuggestion } from "@/lib/recipe-suggest";

type ShoppingItem = {
  id: string;
  name: string;
  quantity: string;
  category: IngredientCategory;
  note: string;
  source: "auto" | "manual";
  checked: boolean;
};

const CATEGORIES: IngredientCategory[] = ["hortifruti", "mercearia", "carnes", "laticinios", "outros"];

export function ShoppingBoard() {
  const today = civilToday();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  return <WeeklyShopping key={weekStart} weekStart={weekStart} today={today} setWeekStart={setWeekStart} />;
}

function WeeklyShopping({ weekStart, today, setWeekStart }: {
  weekStart: string;
  today: string;
  setWeekStart: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [suggestions, setSuggestions] = useState<RecipeSuggestion[]>([]);
  const [aiNote, setAiNote] = useState("");
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [category, setCategory] = useState<IngredientCategory>("hortifruti");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [itemPending, setItemPending] = useState<string | null>(null);
  const [hideChecked, setHideChecked] = useState(false);
  const [editing, setEditing] = useState<{ id: string; name: string; quantity: string; category: IngredientCategory } | null>(null);
  const weekEnd = addCivilDays(weekStart, 6);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [list, hints] = await Promise.all([
        household.shopping(weekStart) as Promise<ShoppingItem[]>,
        household.suggest(weekStart).catch(() => []) as Promise<RecipeSuggestion[]>,
      ]);
      setItems(Array.isArray(list) ? list : []);
      setSuggestions(Array.isArray(hints) ? hints : []);
      setError("");
    } catch {
      setError("Não foi possível abrir a lista.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [weekStart]);

  const refreshSilently = useCallback(() => { void load(true); }, [load]);
  useLiveRefresh(refreshSilently);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const grouped = useMemo(() => {
    const term = foldName(query);
    const visible = items.filter((item) =>
      (!hideChecked || !item.checked) &&
      foldName([item.name, item.note, CATEGORY_LABELS[item.category]].join(" ")).includes(term),
    );
    return CATEGORIES.map((category) => ({
      category, items: visible.filter((item) => item.category === category),
    })).filter((group) => group.items.length > 0);
  }, [items, hideChecked, query]);

  async function copyRemaining() {
    const lines = [`Compras · ${formatDayMonth(weekStart)} — ${formatDayMonth(weekEnd)}`];
    for (const category of CATEGORIES) {
      const missing = items.filter((item) => !item.checked && item.category === category);
      if (!missing.length) continue;
      lines.push("", CATEGORY_LABELS[category]);
      for (const item of missing) {
        lines.push(`• ${[item.name, item.quantity, item.note].filter(Boolean).join(" — ")}`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopyStatus("Pendências da semana copiadas. Agora é só colar na conversa.");
    } catch {
      setCopyStatus("O navegador não permitiu copiar a lista.");
    }
  }

  useEffect(() => {
    if (!copyStatus) return;
    const timer = window.setTimeout(() => setCopyStatus(""), 4000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setPending(true);
    try {
      await household.addItem({ weekStart, name, quantity, category });
      setName("");
      setQuantity("");
      await load();
    } catch {
      setError("Não deu para acrescentar o item.");
    } finally {
      setPending(false);
    }
  }

  async function askAi(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    try {
      const result = (await household.ai(weekStart, aiNote || "Sugira refeições brasileiras simples para o casal.")) as {
        ok: boolean;
        suggestions?: RecipeSuggestion[];
        error?: string;
      };
      if (!result.ok) setError(result.error ?? "A IA não respondeu.");
      else {
        setSuggestions(result.suggestions ?? []);
        setError("");
      }
    } catch {
      setError("A IA gratuita não respondeu agora.");
    } finally {
      setPending(false);
    }
  }

  async function onlyList(recipeId: string) {
    setPending(true);
    setError("");
    try {
      await household.fromRecipe(weekStart, recipeId);
      await load();
    } catch {
      setError("Não foi possível adicionar os ingredientes à lista.");
    } finally {
      setPending(false);
    }
  }

  async function ontoMenu(suggestion: RecipeSuggestion) {
    setPending(true);
    setError("");
    try {
      const days = Array.from({ length: 7 }, (_, index) => addCivilDays(weekStart, index));
      const meals = (await household.meals(weekStart, weekEnd)) as { date: string; mealType: MealType }[];
      const used = new Set(meals.map((meal) => `${meal.date}:${meal.mealType}`));
      const date = days.find((day) => !used.has(`${day}:${suggestion.mealType}`));
      if (!date) {
        setError("Não há horário livre para essa refeição na semana. Escolha outro dia no cardápio.");
        return;
      }
      await household.saveMeal({ date, mealType: suggestion.mealType, recipeId: suggestion.id, weekStart });
      await load();
    } catch {
      setError("Não foi possível incluir essa receita no cardápio.");
    } finally {
      setPending(false);
    }
  }

  async function updateItem(id: string, action: () => Promise<unknown>, message: string) {
    setItemPending(id);
    setError("");
    try {
      await action();
      await load();
    } catch {
      setError(message);
    } finally {
      setItemPending(null);
    }
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing || !editing.name.trim()) return;
    setItemPending(editing.id);
    setError("");
    try {
      await household.updateItem(editing);
      setEditing(null);
      await load();
    } catch {
      setError("Não foi possível editar este item.");
    } finally {
      setItemPending(null);
    }
  }

  async function copyPreviousItems() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const previous = (await household.shopping(addCivilDays(weekStart, -7))) as ShoppingItem[];
      const existing = new Set(items.map((item) => item.name.trim().toLocaleLowerCase("pt-BR")));
      let copied = 0;
      for (const item of previous.filter((entry) => entry.source === "manual")) {
        const key = item.name.trim().toLocaleLowerCase("pt-BR");
        if (existing.has(key)) continue;
        await household.addItem({ weekStart, name: item.name, quantity: item.quantity, category: item.category });
        existing.add(key);
        copied += 1;
      }
      if (!copied) return setError(previous.some((item) => item.source === "manual") ? "Os itens manuais da semana anterior já estão aqui." : "A semana anterior não tem itens manuais para repetir.");
      await load();
    } catch {
      setError("Não foi possível repetir os itens da semana anterior.");
    } finally {
      setPending(false);
    }
  }

  async function resetBought() {
    if (!bought || pending) return;
    setPending(true);
    setError("");
    try {
      await household.resetItems(weekStart);
      setHideChecked(false);
      await load();
    } catch {
      setError("Não foi possível desmarcar os itens comprados.");
    } finally {
      setPending(false);
    }
  }

  const bought = items.filter((item) => item.checked).length;
  const progress = items.length ? Math.round((bought / items.length) * 100) : 0;

  return (
    <section className="collection-view collection-view--wide" aria-labelledby="shopping-title">
      <header className="collection-heading">
        <div>
          <p className="eyebrow">Gerada pelo cardápio</p>
          <h1 id="shopping-title">Lista de compras</h1>
          <p>Os ingredientes do cardápio aparecem aqui. Acrescente o que mais faltar.</p>
        </div>
        <span className="collection-count">
          <ShoppingBasket size={16} aria-hidden="true" />
          {bought} de {items.length} comprados
        </span>
      </header>

      <div className="toolbar">
        <div className="day-controls" aria-label="Semana">
          <button type="button" disabled={pending || !!itemPending} aria-label="Semana anterior" onClick={() => setWeekStart(addCivilDays(weekStart, -7))}>‹</button>
          <button type="button" disabled={pending || !!itemPending} aria-label="Voltar para esta semana" onClick={() => setWeekStart(startOfWeek(today))}>Esta semana</button>
          <button type="button" disabled={pending || !!itemPending} aria-label="Próxima semana" onClick={() => setWeekStart(addCivilDays(weekStart, 7))}>›</button>
        </div>
        <p className="toolbar-label">{formatDayMonth(weekStart)} — {formatDayMonth(weekEnd)}</p>
      </div>
      {error ? <p className="inline-feedback inline-feedback--error" role="alert">{error}</p> : null}
      {loading ? <p className="inline-feedback" role="status">Atualizando a lista…</p> : null}

      {items.length > 0 ? (
        <div className="list-progress" aria-hidden="true">
          <span style={{ width: `${progress}%` }} />
        </div>
      ) : null}

      <form className="add-item-row" onSubmit={(event) => void submit(event)}>
        <label className="visually-hidden" htmlFor="item-name">Item</label>
        <input id="item-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Acrescentar item" />
        <label className="visually-hidden" htmlFor="item-qty">Quantidade</label>
        <input id="item-qty" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Qtd" />
        <label className="visually-hidden" htmlFor="item-cat">Setor</label>
        <select id="item-cat" value={category} onChange={(event) => setCategory(event.target.value as IngredientCategory)}>
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>
          ))}
        </select>
        <button className="identity-action" type="submit" disabled={pending}>Adicionar</button>
      </form>

      <div className="week-actions compact-week-actions">
        <button type="button" className="quiet-button" disabled={pending} onClick={() => void copyPreviousItems()}>
          Repetir itens da semana anterior
        </button>
      </div>

      {items.length === 0 ? (
        <div className="empty-collection">
          <h2>Lista vazia nesta semana</h2>
          <p>Escolham o cardápio e os ingredientes aparecem aqui. Ou peçam à IA o que tem em casa.</p>
          <div className="slot-actions">
            <Link className="identity-action" href="/comidas">Montar cardápio</Link>
            <Link className="quiet-button" href="/pedir">Pedir à IA</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="shopping-tools">
            <label>
              <Search size={18} aria-hidden="true" />
              <input type="search" aria-label="Buscar item ou setor" placeholder="Buscar item ou setor"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <button type="button" className="quiet-button" disabled={bought === items.length || !!itemPending}
              onClick={() => void copyRemaining()}>
              <Copy size={16} aria-hidden="true" /> Copiar pendentes ({items.length - bought})
            </button>
          </div>
          {copyStatus && <p className="inline-feedback" role="status">{copyStatus}</p>}
          <div className="shopping-list-toolbar">
            <label className="check-inline hide-bought">
              <input type="checkbox" checked={hideChecked} onChange={(event) => setHideChecked(event.target.checked)} />
              Esconder o que já compramos
            </label>
            {bought > 0 ? (
              <button type="button" className="quiet-button" disabled={pending} onClick={() => void resetBought()}>
                Desmarcar comprados
              </button>
            ) : null}
          </div>
          {grouped.length === 0 ? (
            <p className="inline-feedback" role="status">{query.trim() ? "Nenhum item corresponde à busca com os filtros atuais." : "Tudo comprado nesta semana!"}</p>
          ) : null}
          {grouped.map((group) => (
            <fieldset className="shopping-list" key={group.category}>
              <legend>{CATEGORY_LABELS[group.category]}</legend>
              {group.items.map((item) => (
                <div className="shopping-row" key={item.id}>
                  <label className="shopping-toggle" htmlFor={`shopping-${item.id}`}>
                    <input
                      id={`shopping-${item.id}`}
                      type="checkbox"
                      checked={item.checked}
                      disabled={itemPending === item.id}
                      onChange={() =>
                        void updateItem(
                          item.id,
                          () => household.toggleItem(item.id, !item.checked),
                          "Não foi possível atualizar este item.",
                        )
                      }
                    />
                    <span className="shopping-check" aria-hidden="true" />
                    <span className="shopping-copy">
                      <strong>{item.name}</strong>
                      <small>{item.note}</small>
                    </span>
                    <span className="shopping-quantity">{item.quantity}</span>
                  </label>
                  {item.source === "manual" ? (
                    <div className="shopping-item-actions">
                      <button
                        type="button"
                        className="quiet-button"
                        disabled={itemPending === item.id}
                        onClick={() => setEditing({ id: item.id, name: item.name, quantity: item.quantity, category: item.category })}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="quiet-button"
                        disabled={itemPending === item.id}
                        aria-label={`Remover ${item.name} da lista`}
                        onClick={() =>
                          void updateItem(
                            item.id,
                            () => household.removeItem(item.id),
                            "Não foi possível remover este item.",
                          )
                        }
                      >
                        {itemPending === item.id ? "…" : "Tirar"}
                      </button>
                    </div>
                  ) : null}
                  {editing?.id === item.id ? (
                    <form className="shopping-edit-form" onSubmit={(event) => void saveEdit(event)}>
                      <label>Nome<input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required /></label>
                      <label>Quantidade<input value={editing.quantity} onChange={(event) => setEditing({ ...editing, quantity: event.target.value })} /></label>
                      <label>Setor<select value={editing.category} onChange={(event) => setEditing({ ...editing, category: event.target.value as IngredientCategory })}>
                        {CATEGORIES.map((cat) => <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>)}
                      </select></label>
                      <div className="form-actions">
                        <button type="submit" className="identity-action" disabled={itemPending === item.id}>Salvar</button>
                        <button type="button" className="quiet-button" onClick={() => setEditing(null)}>Cancelar</button>
                      </div>
                    </form>
                  ) : null}
                </div>
              ))}
            </fieldset>
          ))}
        </>
      )}

      <form className="ai-ask" onSubmit={(event) => void askAi(event)}>
        <label htmlFor="ai-note">{items.length ? "O que dá para cozinhar com essa lista?" : "Pedir ideias à IA"}</label>
        <div className="ai-ask-row">
          <input
            id="ai-note"
            value={aiNote}
            onChange={(event) => setAiNote(event.target.value)}
            placeholder="Ex.: temos frango e banana"
          />
          <button className="identity-action" type="submit" disabled={pending}>
            <Sparkles size={16} aria-hidden="true" /> Sugerir com IA
          </button>
        </div>
      </form>

      {suggestions.length > 0 ? (
        <>
          <h2 className="picker-section">{items.length ? "Que tal cozinhar com o que já tem" : "Ideias para montar a semana"}</h2>
          <ul className="suggestion-grid" aria-label="Sugestões de receitas">
            {suggestions.map((suggestion) => (
              <li key={suggestion.id}>
                <article className="suggestion-card">
                  <p className="eyebrow">{MEAL_SHORT[suggestion.mealType]} {suggestion.quick ? "· Rápida" : ""}</p>
                  <h3>{suggestion.title}</h3>
                  {suggestion.reason ? <p>{suggestion.reason}</p> : null}
                  <p className="suggestion-match">
                    {items.length === 0
                      ? "Incluir no cardápio monta a lista"
                      : `${suggestion.matchedCount}/${suggestion.ingredientCount} já na lista`}
                  </p>
                  {suggestion.missingNames.length > 0 ? (
                    <p className="suggestion-missing">Falta: {suggestion.missingNames.slice(0, 3).join(", ")}</p>
                  ) : (
                    <p className="suggestion-missing">Tudo o que precisa já está na lista</p>
                  )}
                  <div className="suggestion-meta">
                    <span>
                      <Clock3 size={12} aria-hidden="true" /> {suggestion.prepMinutes} min
                    </span>
                  </div>
                  <div className="suggestion-actions">
                    <button type="button" className="quiet-button" disabled={pending} onClick={() => void onlyList(suggestion.id)}>
                      Só na lista
                    </button>
                    <button type="button" className="identity-action" disabled={pending} onClick={() => void ontoMenu(suggestion)}>
                      Incluir no cardápio
                    </button>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
