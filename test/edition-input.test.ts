import assert from "node:assert/strict";
import { test } from "node:test";
import { editionCreate, editionUpdate } from "../src/schema";

test("edition tools preserve copy details and decimal amounts", () => {
  const copy = {
    inventory_number: "A1",
    inventory_aliases: ["B1"],
    edition_label: "AP",
    component_title: "Panel",
    public_credit: "Approved",
    sold_for: { amount: "110.05", currency: "EUR" },
  };
  assert.deepEqual(editionCreate.parse(copy), copy);
  assert.deepEqual(editionUpdate.parse({ notes: "checked" }), { notes: "checked" });
  assert.equal(editionUpdate.safeParse({ sold_for: { amount: "0.001", currency: "EUR" } }).success, false);
});
