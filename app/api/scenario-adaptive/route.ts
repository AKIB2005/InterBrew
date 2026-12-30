import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { normalizeDifficulty, nextDifficulty, updateMastery } from "@/lib/adaptiveScenario";

export async function GET(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const url = new URL(req.url);
  const category = url.searchParams.get("category");
  const userId = authenticated.user.id;
  const { data: settings } = await authenticated.supabase
    .from("scenario_adaptive_settings")
    .select("enabled,fixed_level")
    .eq("user_id", userId)
    .maybeSingle();

  let masteryQuery = authenticated.supabase
    .from("scenario_mastery")
    .select("category,mastery_level,difficulty")
    .eq("user_id", userId);
  let attemptsQuery = authenticated.supabase
    .from("scenario_attempts")
    .select("scenario_id,module_id,category,difficulty,correct,response_time_ms,hints_used,retry_count,recorded_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: false })
    .limit(20);
  if (category) {
    masteryQuery = masteryQuery.eq("category", category);
    attemptsQuery = attemptsQuery.eq("category", category);
  }

  const [{ data: mastery }, { data: attempts }] = await Promise.all([masteryQuery, attemptsQuery]);
  return NextResponse.json({
    settings: settings ?? { enabled: true, fixed_level: "Medium" },
    mastery: mastery ?? [],
    attempts: attempts ?? [],
  });
}

export async function POST(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (body.requestedUserId && body.requestedUserId !== authenticated.user.id) {
    return NextResponse.json({ error: "User ID does not match authenticated user" }, { status: 403 });
  }

  if (Object.prototype.hasOwnProperty.call(body, "enabled") || Object.prototype.hasOwnProperty.call(body, "fixedLevel")) {
    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      return NextResponse.json({ error: "Invalid enabled value" }, { status: 400 });
    }
    if (body.fixedLevel !== undefined && !["Easy", "Medium", "Hard"].includes(body.fixedLevel)) {
      return NextResponse.json({ error: "Invalid fixed level" }, { status: 400 });
    }
    const { data: existing } = await authenticated.supabase
      .from("scenario_adaptive_settings")
      .select("enabled,fixed_level")
      .eq("user_id", authenticated.user.id)
      .maybeSingle();
    const settings = {
      user_id: authenticated.user.id,
      enabled: body.enabled ?? existing?.enabled ?? true,
      fixed_level: body.fixedLevel ?? existing?.fixed_level ?? "Medium",
      updated_at: new Date().toISOString(),
    };
    const { error } = await authenticated.supabase
      .from("scenario_adaptive_settings")
      .upsert(settings, { onConflict: "user_id" });
    if (error) return NextResponse.json({ error: "Could not save settings" }, { status: 500 });
    return NextResponse.json({ settings });
  }

  const category = typeof body.category === "string" ? body.category.trim().slice(0, 100) : "";
  if (!category || typeof body.correct !== "boolean") {
    return NextResponse.json({ error: "Invalid attempt data" }, { status: 400 });
  }
  const validInteger = (value: unknown, max: number) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;
  if (
    !validInteger(body.responseTimeMs ?? 0, 86400000) ||
    !validInteger(body.hintsUsed ?? 0, 100) ||
    !validInteger(body.retryCount ?? 0, 100)
  ) {
    return NextResponse.json({ error: "Invalid attempt metrics" }, { status: 400 });
  }

  const difficulty = normalizeDifficulty(body.difficulty);
  const attempt = {
    user_id: authenticated.user.id,
    scenario_id: Number.isSafeInteger(body.scenarioId) ? body.scenarioId : null,
    module_id: Number.isSafeInteger(body.moduleId) ? body.moduleId : null,
    category,
    difficulty,
    correct: body.correct,
    response_time_ms: body.responseTimeMs ?? 0,
    hints_used: body.hintsUsed ?? 0,
    retry_count: body.retryCount ?? 0,
  };
  const { error: attemptError } = await authenticated.supabase
    .from("scenario_attempts")
    .insert(attempt);
  if (attemptError) return NextResponse.json({ error: "Could not save attempt" }, { status: 500 });

  const [{ data: mastery }, { data: recent }] = await Promise.all([
    authenticated.supabase
      .from("scenario_mastery")
      .select("mastery_level,difficulty")
      .eq("user_id", authenticated.user.id)
      .eq("category", category)
      .maybeSingle(),
    authenticated.supabase
      .from("scenario_attempts")
      .select("correct,response_time_ms,hints_used,retry_count")
      .eq("user_id", authenticated.user.id)
      .eq("category", category)
      .order("recorded_at", { ascending: false })
      .limit(5),
  ]);

  const attemptMetrics = {
    correct: body.correct,
    responseTimeMs: body.responseTimeMs ?? 0,
    hintsUsed: body.hintsUsed ?? 0,
    retryCount: body.retryCount ?? 0,
  };
  const recentMetrics = (recent ?? []).map((item) => ({
    correct: item.correct,
  }));
  const difficultyAfter = nextDifficulty(
    mastery?.difficulty ?? difficulty,
    attemptMetrics,
    recentMetrics,
  );
  const masteryLevel = updateMastery(mastery?.mastery_level ?? 0, attemptMetrics);
  const { error: masteryError } = await authenticated.supabase
    .from("scenario_mastery")
    .upsert({
      user_id: authenticated.user.id,
      category,
      mastery_level: masteryLevel,
      difficulty: difficultyAfter,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id,category" });
  if (masteryError) return NextResponse.json({ error: "Could not update mastery" }, { status: 500 });

  return NextResponse.json({ masteryLevel, difficulty: difficultyAfter });
}
