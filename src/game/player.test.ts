import { describe, expect, it } from "vitest";
import { makeStarterWorld, setBlock } from "../domain/world";
import { makePlayer, updatePlayer } from "./player";

describe("Player movement", () => {
  it("moves W forward and S backward relative to the default camera direction", () => {
    const world = makeStarterWorld();
    const player = makePlayer({ x: 0.5, y: 14, z: 0.5 });
    const startZ = player.position.z;

    updatePlayer(world, player, { forward: true, backward: false, left: false, right: false, jump: false }, 0.1);
    expect(player.position.z).toBeLessThan(startZ);

    const afterForwardZ = player.position.z;
    updatePlayer(world, player, { forward: false, backward: true, left: false, right: false, jump: false }, 0.1);
    expect(player.position.z).toBeGreaterThan(afterForwardZ);
  });
});

const idle = { forward: false, backward: false, left: false, right: false, jump: false };

it("steps past a shallow lip but not into the same lip under a low ceiling", () => {
  const world = makeStarterWorld();
  setBlock(world, { x: 1, y: 18, z: 0 }, "stone");
  const clear = makePlayer({ x: 0.5, y: 18.5, z: 0.5 });
  updatePlayer(world, clear, { ...idle, right: true }, 0.1);
  expect(clear.position.x).toBeGreaterThan(1);
  expect(clear.position.y).toBeGreaterThan(19);

  setBlock(world, { x: 1, y: 20, z: 0 }, "stone");
  const blocked = makePlayer({ x: 0.5, y: 18.5, z: 0.5 });
  updatePlayer(world, blocked, { ...idle, right: true }, 0.1);
  expect(blocked.position.x).toBe(0.5);
});

it("applies fall damage only for long falls and resets tracking on landing", () => {
  const world = makeStarterWorld();
  setBlock(world, { x: 0, y: 18, z: 0 }, "stone");
  for (const [height, maxHp] of [[20, 20], [24, 19]]) {
    const player = makePlayer({ x: 0.5, y: height, z: 0.5 });
    for (let i = 0; i < 600 && !player.grounded; i++) updatePlayer(world, player, idle, 1 / 120);
    expect(player.grounded).toBe(true);
    expect(player.fallStartY).toBeNull();
    expect(player.health).toBeLessThanOrEqual(maxHp);
    if (height === 20) expect(player.health).toBe(20);
    const health = player.health;
    updatePlayer(world, player, idle, 1 / 120);
    expect(player.health).toBe(health);
  }
});
