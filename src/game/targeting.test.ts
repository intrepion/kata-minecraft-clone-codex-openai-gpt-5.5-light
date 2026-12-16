import { expect, it } from "vitest";
import { makeStarterWorld, setBlock } from "../domain/world";
import { raycastBlock } from "./targeting";

it("uses default reach, returns the adjacent face, and handles a ray starting inside a block", () => {
  const world = makeStarterWorld();
  setBlock(world, { x: 3, y: 20, z: 0 }, "stone");
  const direction = { x: 1, y: 0, z: 0 };
  expect(raycastBlock(world, { x: 0.5, y: 20.5, z: 0.5 }, direction)).toMatchObject({
    block: { x: 3, y: 20, z: 0 }, face: { x: 2, y: 20, z: 0 }
  });
  expect(raycastBlock(world, { x: 0.5, y: 20.5, z: 0.5 }, direction, 2)).toBeNull();
  expect(raycastBlock(world, { x: 3.5, y: 20.5, z: 0.5 }, direction)).toEqual({
    block: { x: 3, y: 20, z: 0 }, face: { x: 3, y: 20, z: 0 }, distance: 0
  });
});
