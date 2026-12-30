import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { aggregateAnalytics, filterAnalyticsResults, computeBenchmark } from "@/lib/performanceAnalytics";

const CATEGORIES = ["All", "Interview", "Scenario", "Challenge", "XP"];

export async function GET(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const url = new URL(req.url);
  const rawDays = Number(url.searchParams.get("days") || "30");
  const days = [7, 30, 90].includes(rawDays) ? rawDays : 30;
  const category = CATEGORIES.includes(url.searchParams.get("category") || "All")
    ? url.searchParams.get("category") || "All"
    : "All";
  const admin = createSupabaseAdminClient();
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - (days - 1));

  const personalQuery = admin
    .from("performance_results")
    .select("category,result_type,readiness_score,accuracy,completion_percentage,xp_earned,recorded_at")
    .eq("user_id", authenticated.user.id)
    .gte("recorded_at", cutoff.toISOString())
    .order("recorded_at", { ascending: true });
  if (category !== "All") personalQuery.eq("category", category);

  const { data: personal, error: personalError } = await personalQuery;
  if (personalError) {
    return NextResponse.json({ error: "Could not load performance data" }, { status: 500 });
  }

  const derivedPersonal: Array<Record<string, unknown>> = [...(personal ?? [])];

  const { data: reports, error: reportsError } = await admin
    .from("user_ai_reports")
    .select("score,daily_xp,created_at")
    .eq("user_id", authenticated.user.id)
    .gte("created_at", cutoff.toISOString())
    .order("created_at", { ascending: true });
  if (reportsError) {
    return NextResponse.json({ error: "Could not load interview performance data" }, { status: 500 });
  }
  for (const report of reports ?? []) {
    derivedPersonal.push({
      category: "Interview",
      result_type: "readiness",
      readiness_score: report.score,
      accuracy: report.score,
      completion_percentage: 100,
      xp_earned: report.daily_xp ?? 0,
      recorded_at: report.created_at,
    });
  }

  const { data: scenarios, error: scenariosError } = await admin
    .from("user_module_progress")
    .select("completed,completed_at,updated_at")
    .eq("user_id", authenticated.user.id)
    .gte("updated_at", cutoff.toISOString())
    .order("updated_at", { ascending: true });
  if (scenariosError) {
    return NextResponse.json({ error: "Could not load scenario performance data" }, { status: 500 });
  }
  for (const scenario of scenarios ?? []) {
    derivedPersonal.push({
      category: "Scenario",
      result_type: "scenario",
      readiness_score: scenario.completed ? 100 : 40,
      accuracy: scenario.completed ? 100 : 40,
      completion_percentage: scenario.completed ? 100 : 50,
      xp_earned: 0,
      recorded_at: scenario.completed_at ?? scenario.updated_at,
    });
  }

  const { data: challenges, error: challengesError } = await admin
    .from("leaderboard")
    .select("category,accuracy,xp,recorded_at")
    .eq("user_id", authenticated.user.id)
    .gte("recorded_at", cutoff.toISOString())
    .order("recorded_at", { ascending: true });
  if (challengesError) {
    return NextResponse.json({ error: "Could not load challenge performance data" }, { status: 500 });
  }
  for (const challenge of challenges ?? []) {
    derivedPersonal.push({
      category: challenge.category === "XP" ? "XP" : "Challenge",
      result_type: challenge.category === "XP" ? "xp" : "challenge",
      readiness_score: 0,
      accuracy: challenge.accuracy ?? 0,
      completion_percentage: challenge.accuracy ?? 0,
      xp_earned: challenge.xp ?? 0,
      recorded_at: challenge.recorded_at,
    });
  }

  const filteredPersonal = filterAnalyticsResults(derivedPersonal, {
    days,
    category,
    now: new Date(),
  });

  const benchmarkQuery = admin
    .from("performance_results")
    .select("user_id,readiness_score,accuracy,completion_percentage")
    .gte("recorded_at", cutoff.toISOString());
  if (category !== "All") benchmarkQuery.eq("category", category);
  const { data: benchmarkRows, error: benchmarkError } = await benchmarkQuery;
  if (benchmarkError) {
    return NextResponse.json({ error: "Could not load benchmark data" }, { status: 500 });
  }

  const benchmark = {
    readiness: computeBenchmark(benchmarkRows ?? [], "readiness_score"),
    accuracy: computeBenchmark(benchmarkRows ?? [], "accuracy"),
    completion: computeBenchmark(benchmarkRows ?? [], "completion_percentage"),
  };

  return NextResponse.json({
    data: aggregateAnalytics(filteredPersonal),
    benchmark,
    insufficientData: filteredPersonal.length > 0 && filteredPersonal.length < 3,
  });
}

export async function POST(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (body.userId && body.userId !== authenticated.user.id) {
    return NextResponse.json({ error: "User ID does not match authenticated user" }, { status: 403 });
  }

  const category = CATEGORIES.slice(1).includes(body.category) ? body.category : null;
  const resultType = ["readiness", "scenario", "interview", "xp", "challenge"].includes(body.resultType)
    ? body.resultType
    : null;
  if (!category || !resultType) {
    return NextResponse.json({ error: "Invalid performance category or type" }, { status: 400 });
  }

  const numberInRange = (value: unknown, max: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= max;
  if (
    !numberInRange(body.readinessScore ?? 0, 100) ||
    !numberInRange(body.accuracy ?? 0, 100) ||
    !numberInRange(body.completionPercentage ?? 0, 100) ||
    !numberInRange(body.xpEarned ?? 0, 2147483647)
  ) {
    return NextResponse.json({ error: "Invalid performance values" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("performance_results")
    .insert({
      user_id: authenticated.user.id,
      category,
      result_type: resultType,
      readiness_score: body.readinessScore ?? 0,
      accuracy: body.accuracy ?? 0,
      completion_percentage: body.completionPercentage ?? 0,
      xp_earned: body.xpEarned ?? 0,
      recorded_at: body.recordedAt ? new Date(body.recordedAt).toISOString() : new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) {
    return NextResponse.json({ error: "Could not save performance result" }, { status: 500 });
  }
  return NextResponse.json({ id: data.id }, { status: 201 });
}
