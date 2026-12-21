import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addCivilDays, civilToday, startOfWeek } from "@/lib/dates";
import { household } from "@/lib/household-client";
import { ShoppingBoard } from "./shopping-board";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("finds items without accents and copies all pending sectors even when filtered", async () => {
  vi.spyOn(household, "shopping").mockResolvedValue([
    { id: "1", name: "Maçã", quantity: "4 un", category: "hortifruti", checked: false },
    { id: "2", name: "Leite", quantity: "1 L", category: "laticinios", checked: false },
    { id: "3", name: "Café", category: "mercearia", checked: true },
  ]);
  vi.spyOn(household, "suggest").mockRejectedValue(new Error("offline"));
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<ShoppingBoard />);
  fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "maca" } });
  expect(screen.getByText("Maçã")).toBeVisible();
  expect(screen.queryByText("Leite")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Copiar pendentes (2)" }));
  expect(await screen.findByText(/Pendências da semana copiadas/)).toBeVisible();
  const list = writeText.mock.calls[0]![0];
  expect(list).toContain("Maçã — 4 un");
  expect(list).toContain("Laticínios\n• Leite — 1 L");
  expect(list).not.toContain("Café");
});

it("never replaces a planned meal when all seven slots are taken", async () => {
  const start = startOfWeek(civilToday());
  vi.spyOn(household, "shopping").mockResolvedValue([]);
  vi.spyOn(household, "suggest").mockResolvedValue([
    { id: "1", title: "Sopa", mealType: "dinner", missingNames: [] },
  ]);
  vi.spyOn(household, "meals").mockResolvedValue(
    Array.from({ length: 7 }, (_, i) => ({ date: addCivilDays(start, i), mealType: "dinner" })),
  );
  const save = vi.spyOn(household, "saveMeal").mockResolvedValue({});
  render(<ShoppingBoard />);
  fireEvent.click(await screen.findByRole("button", { name: "Incluir no cardápio" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Não há horário livre/);
  expect(save).not.toHaveBeenCalled();
});
