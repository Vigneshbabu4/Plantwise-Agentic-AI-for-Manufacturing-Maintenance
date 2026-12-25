import { it, expect } from "vitest";
import { Box3 } from "three";
import { buildBot } from "./PlantBotScene";
it("keeps the robot in frame throughout both walking directions", () => {
  const bot = buildBot();
  for (const direction of [-1, 0, 1]) {
    for (let i = 0; i < 16; i++) {
      bot.pose((i * Math.PI) / 8, direction, Math.abs(direction), 1);
      const bounds = new Box3().setFromObject(bot.root, true);
      expect(bounds.min.y).toBeGreaterThan(-0.08);
      expect(bounds.min.y).toBeLessThan(0.08);
      expect(bounds.max.y).toBeLessThan(4.2);
      expect(bounds.min.x).toBeGreaterThan(-1.92);
      expect(bounds.max.x).toBeLessThan(1.92);
      expect(Math.sign(bot.root.rotation.y)).toBe(direction);
    }
  }
});
