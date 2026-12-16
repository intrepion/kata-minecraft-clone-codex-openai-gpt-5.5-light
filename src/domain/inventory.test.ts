import { describe, expect, it } from "vitest";
import { addItem, blockForItem, canCraft, consumeSelected, craft, dropForBlock, makeInventory, type ItemId, type RecipeId } from "./inventory";

describe("Drop Rules and Hotbar", () => {
  it("uses simple but non-universal Drop Rules", () => {
    expect(dropForBlock("dirt")).toBe("dirt");
    expect(dropForBlock("grass")).toBe("dirt");
    expect(dropForBlock("stone")).toBe("cobble");
    expect(dropForBlock("coalOre")).toBe("coal");
    expect(dropForBlock("leaves")).toBeNull();
  });

  it("consumes the selected placeable hotbar item", () => {
    const inventory = makeInventory();
    addItem(inventory, "dirt", 2);

    expect(consumeSelected(inventory)).toBe("dirt");
    expect(blockForItem("dirt")).toBe("dirt");
    expect(inventory.counts.dirt).toBe(1);
  });

  it("crafts the MVP resource progression recipes and rejects unaffordable work", () => {
    const inventory = makeInventory();
    addItem(inventory, "log", 1);

    expect(craft(inventory, "planks")).toBe(true);
    expect(inventory.counts.plank).toBe(4);
    expect(craft(inventory, "craftingTable")).toBe(true);
    expect(craft(inventory, "woodPickaxe")).toBe(false);

    addItem(inventory, "plank", 5);
    expect(craft(inventory, "sticks")).toBe(true);
    expect(canCraft(inventory, "woodPickaxe", true)).toBe(true);
    expect(craft(inventory, "woodPickaxe", true)).toBe(true);
    expect(inventory.counts.woodPickaxe).toBe(1);
  });
});

it("preserves placeable wood and utility blocks while tools and materials cannot be placed", () => {
  for (const type of ["log", "plank", "craftingTable", "torch"] as const) {
    expect(dropForBlock(type)).toBe(type);
    expect(blockForItem(type)).toBe(type);
  }
  for (const type of ["stick", "coal", "woodPickaxe"] as const) expect(blockForItem(type)).toBeNull();
});

it("crafts with a full hotbar without overwriting any occupied slot", () => {
  const inventory = makeInventory();
  const available: ItemId[] = ["dirt", "log", "plank", "woodPickaxe", "torch"];
  for (const item of available) addItem(inventory, item, 5);
  expect(canCraft(inventory, "sticks")).toBe(true);
  expect(craft(inventory, "sticks")).toBe(true);
  expect(inventory.counts.stick).toBe(4);
  expect(inventory.hotbar).toEqual(available);
  expect(() => canCraft(inventory, "unknown" as RecipeId)).toThrow("Unknown recipe unknown");
});
