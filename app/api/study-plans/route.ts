import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/supabaseServerAuth";
import { createSupabaseAdminClient } from "@/lib/supabaseAdmin";
import { generateStudyPlan } from "@/lib/studyPlan";

export async function GET(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data: plan, error: planError } = await admin
    .from("study_plans")
    .select("*")
    .eq("user_id", authenticated.user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (planError) {
    return NextResponse.json({ error: "Could not load study plan" }, { status: 500 });
  }
  if (!plan) return NextResponse.json({ plan: null, tasks: [] });

  const { data: tasks, error: taskError } = await admin
    .from("study_plan_tasks")
    .select("*")
    .eq("plan_id", plan.id)
    .eq("user_id", authenticated.user.id)
    .order("day_number", { ascending: true });
  if (taskError) {
    return NextResponse.json({ error: "Could not load study tasks" }, { status: 500 });
  }
  return NextResponse.json({ plan, tasks: tasks ?? [] });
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
  if (body.requestedUserId && body.requestedUserId !== authenticated.user.id) {
    return NextResponse.json({ error: "User ID does not match authenticated user" }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();
  const userId = authenticated.user.id;
  const [
    dashboard,
    profile,
    collectionProgress,
    scenarioProgress,
    interviewReports,
  ] = await Promise.all([
    admin.from("user_dashboards").select("streak, readiness_score, this_week").eq("user_id", userId).maybeSingle(),
    admin.from("profiles").select("xp, interviews_taken, last_activity").eq("id", userId).maybeSingle(),
    admin.from("user_collection_module_progress").select("completed").eq("user_id", userId),
    admin.from("user_module_progress").select("completed").eq("user_id", userId),
    admin.from("user_ai_reports").select("score, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(5),
  ]);

  if ([dashboard, profile, collectionProgress, scenarioProgress, interviewReports].some((result) => result.error)) {
    return NextResponse.json({ error: "Could not load learner progress" }, { status: 500 });
  }

  const collectionCompleted = collectionProgress.data?.filter((row) => row.completed).length ?? 0;
  const scenarioCompleted = scenarioProgress.data?.filter((row) => row.completed).length ?? 0;
  const interviewCompleted = profile.data?.interviews_taken ?? 0;
  const metricScores = [
    { area: "Collections", score: collectionCompleted },
    { area: "Scenarios", score: scenarioCompleted },
    { area: "Mock Interviews", score: interviewCompleted },
  ];
  const weakest = metricScores.reduce((lowest, metric) =>
    metric.score < lowest.score ? metric : lowest,
  ).area;

  const readinessValue = dashboard.data?.readiness_score;
  const readinessScore = typeof readinessValue === "number"
    ? readinessValue
    : readinessValue?.readiness_score ?? 0;

  const focusArea = body.focusArea || (weakest !== "Collections" ? weakest : "Balanced");
  const generated = generateStudyPlan({
    durationDays: body.durationDays,
    focusArea,
    readinessScore,
    dashboardActivity: dashboard.data?.this_week ?? null,
    interviewReports: interviewReports.data ?? [],
    scenarioResults: scenarioProgress.data ?? [],
  });

  const { data: oldPlans, error: oldPlansError } = await admin
    .from("study_plans")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "active");
  if (oldPlansError) {
    return NextResponse.json({ error: "Could not load the current study plan" }, { status: 500 });
  }

  const { data: plan, error: planError } = await admin
    .from("study_plans")
    .insert({ ...generated.plan, user_id: userId })
    .select("*")
    .single();
  if (planError || !plan) {
    return NextResponse.json({ error: "Could not save study plan" }, { status: 500 });
  }

  const taskRows = generated.tasks.map((task) => ({
    ...task,
    plan_id: plan.id,
    user_id: userId,
  }));
  const { data: tasks, error: taskError } = await admin
    .from("study_plan_tasks")
    .insert(taskRows)
    .select("*")
    .order("day_number", { ascending: true });
  if (taskError) {
    const { error: cleanupError } = await admin
      .from("study_plans")
      .delete()
      .eq("id", plan.id)
      .eq("user_id", userId);
    if (cleanupError) {
      console.error("Could not remove incomplete study plan:", cleanupError.message);
    }
    return NextResponse.json({ error: "Could not save study plan tasks" }, { status: 500 });
  }

  if (oldPlans?.length) {
    const { error: deleteError } = await admin
      .from("study_plans")
      .delete()
      .in("id", oldPlans.map((oldPlan) => oldPlan.id))
      .eq("user_id", userId);
    if (deleteError) {
      const { error: cleanupError } = await admin
        .from("study_plans")
        .delete()
        .eq("id", plan.id)
        .eq("user_id", userId);
      if (cleanupError) {
        console.error("Could not remove replacement study plan:", cleanupError.message);
      }
      return NextResponse.json({ error: "Could not replace the current study plan" }, { status: 500 });
    }
  }

  return NextResponse.json({ plan, tasks: tasks ?? [] }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const authenticated = await authenticateRequest(req);
  if (!authenticated) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  if (typeof body.taskId !== "string" || !["completed", "active", "upcoming"].includes(body.status)) {
    return NextResponse.json({ error: "Invalid task update" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: task, error } = await admin
    .from("study_plan_tasks")
    .update({
      status: body.status,
      completed_at: body.status === "completed" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", body.taskId)
    .eq("user_id", authenticated.user.id)
    .select("*")
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: "Could not update study task" }, { status: 500 });
  }
  if (!task) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }
  if (body.status === "completed") {
    const { data: nextTask, error: nextTaskError } = await admin
      .from("study_plan_tasks")
      .select("*")
      .eq("plan_id", task.plan_id)
      .eq("user_id", authenticated.user.id)
      .eq("status", "upcoming")
      .order("day_number", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextTaskError) {
      return NextResponse.json({ error: "Could not load the next study task" }, { status: 500 });
    }
    if (nextTask) {
      const { error: activationError } = await admin
        .from("study_plan_tasks")
        .update({ status: "active", updated_at: new Date().toISOString() })
        .eq("id", nextTask.id)
        .eq("user_id", authenticated.user.id);
      if (activationError) {
        return NextResponse.json({ error: "Could not activate the next study task" }, { status: 500 });
      }
    }
  }
  return NextResponse.json({ task });
}
