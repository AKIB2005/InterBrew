import assert from "node:assert/strict";
import test from "node:test";
import {
  nextDifficulty,
  selectScenario,
  updateMastery,
} from "../lib/adaptiveScenario.js";

test("raises difficulty after strong performance", () => {
  assert.equal(
    nextDifficulty(
      "Medium",
      { correct: true, responseTimeMs: 8000, hintsUsed: 0, retryCount: 0 },
      [{ correct: true }, { correct: true }, { correct: true }],
    ),
    "Hard",
  );
});

test("lowers difficulty after weak performance", () => {
  assert.equal(
    nextDifficulty(
      "Hard",
      { correct: false, responseTimeMs: 70000, hintsUsed: 2, retryCount: 2 },
      [{ correct: false }, { correct: false }, { correct: false }],
    ),
    "Medium",
  );
});

test("category isolation and repeated-scenario avoidance", () => {
  const catalog = [
    { id: 1, category: "1", difficulty: "Medium" },
    { id: 2, category: "1", difficulty: "Medium" },
    { id: 3, category: "2", difficulty: "Medium" },
  ];
  assert.equal(
    selectScenario(catalog, {
      category: "1",
      targetDifficulty: "Medium",
      recentIds: [1],
    }).id,
    2,
  );
});

test("fallback uses available scenario when target level is missing", () => {
  const catalog = [{ id: 9, category: "9", difficulty: "Easy" }];
  assert.equal(
    selectScenario(catalog, { category: "9", targetDifficulty: "Hard" }).id,
    9,
  );
});

test("mastery updates for correct and weak attempts", () => {
  assert.equal(updateMastery(50, { correct: true, hintsUsed: 1, retryCount: 1 }), 56);
  assert.equal(updateMastery(50, { correct: false, hintsUsed: 2, retryCount: 2 }), 41);
});
