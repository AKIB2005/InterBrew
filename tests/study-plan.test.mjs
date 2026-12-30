import assert from "node:assert/strict";
import test from "node:test";
import {
  generateStudyPlan,
  normalizeStudyPlanInput,
} from "../lib/studyPlan.js";

test("normalizes duration and focus input", () => {
  assert.deepEqual(
    normalizeStudyPlanInput({ durationDays: 99, focusArea: "Scenarios", readinessScore: 72 }),
    { durationDays: 30, focusArea: "Scenarios", readinessScore: 72 },
  );
  assert.equal(
    normalizeStudyPlanInput({ durationDays: 0, focusArea: "Unknown" }).focusArea,
    "Balanced",
  );
});

test("generates one active task and valid action paths", () => {
  const generated = generateStudyPlan({
    durationDays: 7,
    focusArea: "Balanced",
    readinessScore: 35,
  });

  assert.equal(generated.tasks.length, 7);
  assert.equal(generated.tasks.filter((task) => task.status === "active").length, 1);
  assert.equal(generated.tasks[0].status, "active");
  assert.ok(generated.tasks.every((task) => [
    "/collections",
    "/scenario-practice",
    "/challenges",
    "/dashboard",
  ].includes(task.action_path)));
});

test("keeps category isolation and day sequence", () => {
  const generated = generateStudyPlan({
    durationDays: 3,
    focusArea: "Challenges",
    readinessScore: 80,
  });
  assert.ok(generated.tasks.every((task) =>
    task.task_type === "challenge" && task.action_path === "/challenges",
  ));
  assert.deepEqual(
    generated.tasks.map((task) => task.day_number),
    [1, 2, 3],
  );
});
