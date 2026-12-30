export const DIFFICULTIES = ["Easy", "Medium", "Hard"];

export function normalizeDifficulty(value) {
  const level = String(value || "").trim().toLowerCase();
  if (level === "easy") return "Easy";
  if (level === "hard") return "Hard";
  return "Medium";
}

/*
 * Scoring model:
 * correctness: +2 / -2; response under 15s: +1, over 60s: -1;
 * each hint: -1; retries above one: -1; recent 5-attempt accuracy: +1 >=80%, -1 <=40%.
 * Scores >=3 increase one level, <=-3 decrease one level.
 * Mastery: +8 correct / -5 incorrect, minus one per hint/retry (capped at 5).
 */
export function nextDifficulty(current, attempt, recentAttempts = []) {
  let score = attempt.correct ? 2 : -2;
  if (attempt.responseTimeMs > 0 && attempt.responseTimeMs < 15000) score += 1;
  if (attempt.responseTimeMs > 60000) score -= 1;
  score -= Math.min(5, attempt.hintsUsed || 0);
  score -= Math.min(5, attempt.retryCount || 0);

  const recent = (recentAttempts || []).slice(-5);
  if (recent.length >= 3) {
    const correctRate = recent.filter((item) => item.correct).length / recent.length;
    if (correctRate >= 0.8) score += 1;
    if (correctRate <= 0.4) score -= 1;
  }

  const index = DIFFICULTIES.indexOf(normalizeDifficulty(current));
  const change = score >= 3 ? 1 : score <= -3 ? -1 : 0;
  return DIFFICULTIES[Math.max(0, Math.min(2, index + change))];
}

export function updateMastery(current, attempt) {
  const base = Math.min(100, Math.max(0, Number(current) || 0));
  const hints = Math.min(5, Number(attempt.hintsUsed) || 0);
  const retries = Math.min(5, Number(attempt.retryCount) || 0);
  return Math.min(100, Math.max(0, base + (attempt.correct ? 8 : -5) - hints - retries));
}

export function selectScenario(catalog, { targetDifficulty = "Medium", recentIds = [], category } = {}) {
  const list = Array.isArray(catalog) ? catalog : [];
  if (list.length === 0) return null;

  const categoryList = category
    ? list.filter((item) => String(item.category || item.id) === String(category))
    : list;
  const pool = categoryList.length ? categoryList : list;
  const fresh = pool.filter((item) => !recentIds.map(String).includes(String(item.id)));
  const candidates = fresh.length ? fresh : pool;
  const exact = candidates.filter(
    (item) => normalizeDifficulty(item.difficulty) === normalizeDifficulty(targetDifficulty),
  );
  const valid = exact.length ? exact : candidates;
  return [...valid].sort((a, b) => String(a.id).localeCompare(String(b.id)))[0];
}
