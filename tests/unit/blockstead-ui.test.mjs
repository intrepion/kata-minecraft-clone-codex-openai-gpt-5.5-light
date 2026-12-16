import { JSDOM } from "jsdom";
import { afterEach, expect, test, vi } from "vitest";
import { makeInventory } from "../../src/domain/inventory";
import { makeSurvivalState } from "../../src/domain/survival";
import { MeshStandardMaterial } from "three";
import { SAVE_KEY } from "../../src/domain/persistence";

const gpu = vi.hoisted(() => ({ draw: vi.fn(), resize: vi.fn() }));
vi.mock("three", async (original) => {
  const actual = await original();
  return {
    ...actual,
    WebGLRenderer: class {
      domElement = document.createElement("canvas");
      setPixelRatio() {}
      setSize = gpu.resize;
      render = gpu.draw;
    },
  };
});

let dom;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  dom?.window.close();
});

function savedScene({
  position = { x: 0.5, y: 19, z: 0.5 },
  health = 20,
  edits = [],
  inventory = makeInventory(),
} = {}) {
  return {
    seed: 4109,
    player: { position, health },
    inventory,
    survival: makeSurvivalState(),
    edits,
  };
}

async function open({ saved, noApp = false, omit = [] } = {}) {
  vi.resetModules();
  gpu.draw.mockClear();
  gpu.resize.mockClear();
  dom = new JSDOM(noApp ? "<main></main>" : '<div id="app"></div>', {
    url: "http://127.0.0.1/",
  });
  const { window } = dom;
  const { document, localStorage } = window;
  if (omit.length) {
    const root = document.getElementById("app");
    const html = Object.getOwnPropertyDescriptor(window.Element.prototype, "innerHTML");
    Object.defineProperty(root, "innerHTML", {
      set(markup) {
        html.set.call(this, markup);
        for (const selector of omit) this.querySelector(selector)?.remove();
      },
    });
  }
  if (saved) localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
  window.HTMLCanvasElement.prototype.requestPointerLock = vi.fn(async () => {
    throw new window.DOMException("Pointer lock denied", "NotAllowedError");
  });
  let now = 100,
    frame;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const oscillator = vi.fn();
  class Audio {
    currentTime = 0;
    createOscillator() {
      return {
        frequency: {},
        connect(gain) {
          return gain;
        },
        start: oscillator,
        stop() {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
  }
  for (const [key, value] of Object.entries({
    window,
    document,
    localStorage,
    AudioContext: Audio,
    requestAnimationFrame(callback) {
      frame = callback;
    },
  }))
    vi.stubGlobal(key, value);
  if (noApp) {
    await expect(import("../../src/main")).rejects.toThrow("Missing #app");
    return;
  }
  await import("../../src/main");
  const $ = (s) => document.querySelector(s);
  return {
    $,
    world: window.__blockstead,
    oscillator,
    window,
    click(s) {
      $(s).click();
    },
    text(s) {
      return $(s).textContent;
    },
    tick(n = 1) {
      for (let i = 0; i < n; i++) frame((now += 50));
    },
    saved() {
      return JSON.parse(localStorage.getItem(SAVE_KEY));
    },
    key(code, down = true) {
      window.dispatchEvent(
        new window.KeyboardEvent(down ? "keydown" : "keyup", { code }),
      );
    },
    mouse(type, button, target = $(".game"), movementX = 0, movementY = 0) {
      const event = new window.MouseEvent(type, {
        button,
        movementX,
        movementY,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperties(event, {
        movementX: { value: movementX },
        movementY: { value: movementY },
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    },
    locked(value) {
      Object.defineProperty(document, "pointerLockElement", {
        configurable: true,
        value: value ? $("canvas") : null,
      });
      document.dispatchEvent(new window.Event("pointerlockchange"));
    },
  };
}

function aimFlat(game) {
  game.locked(true);
  game.mouse("mousemove", 0, game.window.document, 0, -0.72 / 0.0022);
  game.locked(false);
}

test("mounts the authored world, tracks movement and pointer lock, and updates the HUD", async () => {
  const game = await open();
  game.tick();
  expect(game.text("h1")).toBe("Blockstead");
  expect(game.world.snapshot().renderedVertices).toBeGreaterThan(1000);
  expect(gpu.draw).toHaveBeenCalled();
  game.click(".game");
  expect(game.$("canvas").requestPointerLock).toHaveBeenCalledOnce();
  expect(game.mouse("contextmenu", 2)).toBe(true);
  game.mouse("mousemove", 0, game.window.document, 10, 20);
  game.locked(true);
  expect(game.window.document.body.classList.contains("locked")).toBe(true);
  game.mouse("mousemove", 0, game.window.document, -20, 12);
  game.locked(false);
  expect(game.window.document.body.classList.contains("locked")).toBe(false);
  for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "Space"]) {
    game.key(code);
    game.tick(2);
    game.key(code, false);
  }
  game.key("Digit5");
  expect(game.world.snapshot().inventory.selected).toBe(4);
  game.key("Digit5", false);
  game.world.selectHotbar(-50);
  expect(game.world.snapshot().inventory.selected).toBe(0);
  game.world.selectHotbar(199);
  expect(game.world.snapshot().inventory.selected).toBe(4);
  game.tick();
  expect(game.text(".hotbar-slot.active strong")).toBe("torch");
  game.window.dispatchEvent(new game.window.Event("resize"));
  expect(gpu.resize).toHaveBeenCalledTimes(2);
});

test("mining progresses only while held, recovers the resource and supports right-click placement", async () => {
  const block = { x: 0, y: 20, z: -2 };
  const inventory = makeInventory();
  inventory.counts.dirt = 2;
  const game = await open({
    saved: savedScene({ edits: [["0,20,-2", "dirt"]], inventory }),
  });
  game.click(".game");
  expect(game.world.mineTarget()).toBe(false);
  expect(game.world.placeSelected()).toBe(false);
  aimFlat(game);
  game.tick();
  expect(game.world.snapshot().targetBlock).toBe("dirt");
  game.mouse("mousedown", 0);
  game.tick(2);
  expect(game.text("#mining")).toMatch(/%/);
  game.mouse("mouseup", 1, game.window);
  game.tick();
  expect(game.text("#mining")).toMatch(/%/);
  game.mouse("mouseup", 0, game.window);
  game.tick();
  expect(game.text("#mining")).toBe("idle");
  game.world.setPlayerPosition({ x: 0.5, y: 19, z: 0.5 });
  game.mouse("mousedown", 0);
  for (let step = 0; step < 12 && game.world.blockAt(block) !== "air"; step++) {
    game.world.setPlayerPosition({ x: 0.5, y: 19, z: 0.5 });
    game.tick();
  }
  expect(game.world.blockAt(block)).toBe("air");
  expect(game.world.snapshot().inventory.counts.dirt).toBe(3);
  expect(game.oscillator).toHaveBeenCalled();
  const second = { x: 0, y: 20, z: -3 };
  expect(game.world.placeAt(second)).toBe(true);
  game.mouse("mouseup", 0, game.window);
  game.world.setPlayerPosition({ x: 0.5, y: 19, z: 0.5 });
  game.tick();
  game.mouse("mousedown", 2);
  expect(game.world.snapshot().survival.cue).toBe("place");
  game.world.save();
  expect(game.saved().edits).toContainEqual(["0,20,-3", "dirt"]);
  game.tick();
  expect(game.text("#save-state")).toBe("saved");
  game.world.clearSave();
  game.tick();
  expect(game.text("#save-state")).toBe("unsaved");
});

test.each([null, "woodPickaxe", "stonePickaxe"])(
  "ore drops depend on the selected tool: %s",
  async (tool) => {
    const inventory = makeInventory();
    if (tool) {
      inventory.hotbar[3] = tool;
      inventory.counts[tool] = 1;
      inventory.selected = 3;
    }
    const game = await open({
      saved: savedScene({ inventory, edits: [["0,20,-2", "coalOre"]] }),
    });
    aimFlat(game);
    game.tick();
    expect(game.world.snapshot().targetBlock).toBe("coalOre");
    game.mouse("mousedown", 0);
    game.tick();
    expect(game.text("#mining")).toMatch(/%/);
    expect(game.world.mineTarget()).toBe(true);
    expect(game.world.snapshot().inventory.counts.coal).toBe(tool ? 1 : 0);
    expect(game.world.mineTarget()).toBe(false);
    expect(game.world.placeAt({ x: 0, y: 20, z: -2 })).toBe(false);
    if (tool) expect(game.world.snapshot().inventory.counts[tool]).toBe(1);
  },
);

test("crafting table requirements and recipes update the displayed availability", async () => {
  const game = await open();
  game.world.give("log", 3);
  game.tick();
  expect(game.$('[data-recipe="planks"]').dataset.affordable).toBe("true");
  expect(game.world.canCraft("woodPickaxe")).toBe(false);
  game.click("#recipes");
  for (let i = 0; i < 3; i++) game.click('[data-recipe="planks"]');
  game.click('[data-recipe="sticks"]');
  game.click('[data-recipe="craftingTable"]');
  const state = game.world.snapshot();
  const key = state.inventory.hotbar.indexOf("craftingTable");
  expect(key).toBeGreaterThanOrEqual(0);
  game.world.selectHotbar(key);
  expect(
    game.world.placeAt({
      x: Math.floor(state.player.x) + 1,
      y: Math.floor(state.player.y),
      z: Math.floor(state.player.z),
    }),
  ).toBe(true);
  expect(game.world.canCraft("woodPickaxe")).toBe(true);
  expect(game.world.craft("woodPickaxe")).toBe(true);
  expect(game.world.snapshot().inventory.counts.woodPickaxe).toBe(1);
});

test("night pressure, respawn, and a distant torch use the live display and persistence", async () => {
  const game = await open({
    saved: savedScene({ position: { x: 47.5, y: 20, z: 47.5 }, health: 0.02 }),
  });
  game.click(".game");
  game.world.setTimeOfDay(-0.25);
  game.tick();
  expect(game.world.snapshot().survival).toMatchObject({
    night: true,
    cue: "respawn",
    respawns: 1,
  });
  expect(game.oscillator.mock.calls).toHaveLength(2);
  game.world.setPlayerPosition({ x: 47.5, y: 20, z: 47.5 });
  game.world.give("torch");
  game.world.selectHotbar(4);
  expect(game.world.placeAt({ x: 48, y: 20, z: 47 })).toBe(true);
  expect(game.world.snapshot().survival.protected).toBe(true);
  game.tick();
  expect(game.text("#protection")).toBe("protected");
  game.world.setHealth(-10);
  game.world.tickSurvival(1);
  expect(game.world.snapshot().survival.respawns).toBe(2);
  game.world.save();
  expect(game.saved().survival.respawns).toBe(2);
});

test("missing app markup fails clearly instead of booting the renderer", async () => {
  await open({ noApp: true });
  expect(gpu.draw).not.toHaveBeenCalled();
});

test("a stripped-down host can omit its HUD and still render, move and save", async () => {
  const game = await open({
    omit: ["#health", "#target", "#mining", "#time", "#protection", "#save-state", "#hotbar", "#recipes"],
  });
  const before = game.world.snapshot().player.z;
  game.key("KeyW");
  game.tick(2);
  game.key("KeyW", false);
  expect(game.world.snapshot().player.z).toBeLessThan(before);
  expect(game.$("canvas")).toBeTruthy();
  expect(gpu.draw).toHaveBeenCalled();
  game.world.tickSurvival(1);
  expect(game.world.snapshot().survival.respawns).toBe(0);
  game.world.save();
  expect(game.saved().player.position.z).toBeLessThan(before);
});

test("a missing game container fails before allocating a renderer", async () => {
  await expect(open({ omit: [".game"] })).rejects.toThrow("Missing game host");
  expect(gpu.draw).not.toHaveBeenCalled();
});

test("rebuilding a multi-material chunk releases every old material and its geometry", async () => {
  const game = await open();
  game.tick();
  const [scene] = gpu.draw.mock.calls.at(-1);
  const old = scene.children.find((object) => object.isMesh);
  expect(old).toBeDefined();
  const extra = new MeshStandardMaterial();
  const original = old.material;
  old.material = [original, extra];
  const release = [old.geometry, original, extra].map((object) => vi.spyOn(object, "dispose"));
  expect(game.world.placeAt({ x: -31, y: 20, z: -31 })).toBe(true);
  for (const disposed of release) expect(disposed).toHaveBeenCalledTimes(1);
  expect(scene.children).not.toContain(old);
});
