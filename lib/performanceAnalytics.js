export const ANALYTICS_RANGES = [7, 30, 90];

export function filterAnalyticsResults(results, { days = 30, category = "All", now = new Date() }) {
  const range = ANALYTICS_RANGES.includes(Number(days)) ? Number(days) : 30;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (range - 1));

  return (Array.isArray(results) ? results : []).filter((row) => {
    const recorded = new Date(row.recorded_at);
    if (Number.isNaN(recorded.getTime()) || recorded < start || recorded > now) return false;
    return category === "All" || row.category === category;
  });
}

export function aggregateAnalytics(results) {
  const rows = Array.isArray(results) ? results : [];
  const byDate = new Map();

  for (const row of rows) {
    const date = new Date(row.recorded_at).toISOString().slice(0, 10);
    if (!byDate.has(date)) {
      byDate.set(date, {
        date,
        readiness: [],
        accuracy: [],
        completion: [],
        xp: [],
      });
    }
    const bucket = byDate.get(date);
    bucket.readiness.push(Number(row.readiness_score) || 0);
    bucket.accuracy.push(Number(row.accuracy) || 0);
    bucket.completion.push(Number(row.completion_percentage) || 0);
    bucket.xp.push(Number(row.xp_earned) || 0);
  }

  const average = (values) =>
    values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;

  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, bucket]) => ({
      date: bucket.date,
      readiness: average(bucket.readiness),
      accuracy: average(bucket.accuracy),
      completion: average(bucket.completion),
      xp: bucket.xp.reduce((sum, value) => sum + value, 0),
    }));
}

export function formatAnalyticsCsv(rows) {
  const safe = (value) => {
    const text = String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  };
  const header = ["Date", "Readiness", "Accuracy", "Completion", "XP"];
  const body = (Array.isArray(rows) ? rows : []).map((row) =>
    [row.date, row.readiness, row.accuracy, row.completion, row.xp].map(safe).join(","),
  );
  return [header.map(safe).join(","), ...body].join("\n");
}

export function computeBenchmark(rows, metric) {
  if (!Array.isArray(rows) || new Set(rows.map((row) => row.user_id).filter(Boolean)).size < 5) {
    return null;
  }
  const values = rows
    .map((row) => Number(row[metric]))
    .filter((value) => Number.isFinite(value));
  if (values.length < 5) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}
