import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateAnalytics,
  computeBenchmark,
  filterAnalyticsResults,
  formatAnalyticsCsv,
} from "../lib/performanceAnalytics.js";

test("date filtering supports ranges and category isolation", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const rows = [
    { category: "Scenario", recorded_at: "2026-12-29T10:00:00Z" },
    { category: "Interview", recorded_at: "2026-12-20T10:00:00Z" },
    { category: "Scenario", recorded_at: "2026-11-01T10:00:00Z" },
  ];
  assert.equal(filterAnalyticsResults(rows, { days: 7, category: "Scenario", now }).length, 1);
  assert.equal(filterAnalyticsResults(rows, { days: 30, category: "All", now }).length, 2);
  assert.equal(filterAnalyticsResults(rows, { days: 90, category: "All", now }).length, 3);
});

test("aggregation produces one point per date", () => {
  const rows = [
    { recorded_at: "2026-12-29T10:00:00Z", readiness_score: 60, accuracy: 80, completion_percentage: 50, xp_earned: 100 },
    { recorded_at: "2026-12-29T12:00:00Z", readiness_score: 80, accuracy: 100, completion_percentage: 70, xp_earned: 50 },
  ];
  assert.deepEqual(aggregateAnalytics(rows), [{
    date: "2026-12-29",
    readiness: 70,
    accuracy: 90,
    completion: 60,
    xp: 150,
  }]);
});

test("benchmarks are withheld until five distinct users contribute", () => {
  assert.equal(computeBenchmark([{ user_id: "a", readiness_score: 50 }], "readiness_score"), null);
  const repeatedUserRows = Array.from({ length: 5 }, () => ({
    user_id: "a",
    readiness_score: 70,
  }));
  assert.equal(computeBenchmark(repeatedUserRows, "readiness_score"), null);
  const rows = [50, 60, 70, 80, 90].map((readiness_score, index) => ({
    user_id: `user-${index}`,
    readiness_score,
  }));
  assert.equal(computeBenchmark(rows, "readiness_score"), 70);
});

test("CSV export is formatted and escaped", () => {
  const csv = formatAnalyticsCsv([{ date: "2026-12-29", readiness: 70, accuracy: 90, completion: 60, xp: 150 }]);
  assert.match(csv, /^"Date","Readiness","Accuracy","Completion","XP"/);
  assert.match(csv, /"2026-12-29","70","90","60","150"/);
});
