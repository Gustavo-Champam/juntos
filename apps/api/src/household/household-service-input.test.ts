import { describe, expect, it } from "vitest";

import type { Database } from "../db/pool.js";
import { HouseholdInputError, HouseholdService } from "./household-service.js";

const service = new HouseholdService({} as Database);

describe("HouseholdService shopping input", () => {
  it("rejects malformed manual items before touching the database", async () => {
    await expect(
      service.addShoppingItem("user", {
        weekStart: "2026-09-14",
        name: "Leite",
        quantity: 2 as never,
        category: "laticinios",
      }),
    ).rejects.toBeInstanceOf(HouseholdInputError);
  });

  it("rejects unknown categories when editing a manual item", async () => {
    await expect(
      service.updateShoppingItem("user", {
        id: "item",
        name: "Leite",
        quantity: "2 L",
        category: "farmacia" as never,
      }),
    ).rejects.toBeInstanceOf(HouseholdInputError);
  });
});
