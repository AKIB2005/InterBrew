export const STUDY_FOCUS_AREAS = [
  "Balanced",
  "Collections",
  "Scenarios",
  "Challenges",
  "Mock Interviews",
];

export function normalizeStudyPlanInput(input = {}) {
  const duration = Number(input.durationDays);
  const durationDays = Number.isInteger(duration)
    ? Math.min(30, Math.max(1, duration))
    : 7;
  const focusArea = STUDY_FOCUS_AREAS.includes(input.focusArea)
    ? input.focusArea
    : "Balanced";

  return {
    durationDays,
    focusArea,
    readinessScore: Math.min(100, Math.max(0, Number(input.readinessScore) || 0)),
  };
}

export function generateStudyTasks({ durationDays, focusArea, readinessScore }) {
  const templates = {
    Collections: [
      ["Review a weak collection topic", "collections", "/collections", 30],
      ["Complete two collection problems", "collection", "/collections", 40],
      ["Run a collection mock interview", "interview", "/collections", 35],
    ],
    Scenarios: [
      ["Practice an operating-system scenario", "scenario", "/scenario-practice", 30],
      ["Review scenario mistakes", "lesson", "/scenario-practice", 25],
      ["Complete a timed scenario set", "scenario", "/scenario-practice", 40],
    ],
    Challenges: [
      ["Solve a coding challenge", "challenge", "/challenges", 35],
      ["Practice a weak challenge category", "challenge", "/challenges", 40],
      ["Replay a recent challenge", "challenge", "/challenges", 25],
    ],
    "Mock Interviews": [
      ["Complete a mock interview round", "interview", "/collections", 45],
      ["Review interview feedback", "lesson", "/dashboard", 20],
      ["Practice a focused follow-up round", "interview", "/collections", 35],
    ],
    Balanced: [
      ["Study a weak collection topic", "lesson", "/collections", 30],
      ["Complete a scenario practice set", "scenario", "/scenario-practice", 35],
      ["Solve a challenge", "challenge", "/challenges", 35],
      ["Run a mock interview", "interview", "/collections", 40],
    ],
  };

  const source = templates[focusArea];
  return Array.from({ length: durationDays }, (_, index) => {
    const template = source[index % source.length];
    const effortAdjustment = readinessScore < 40 && index === 0 ? 5 : 0;
    return {
      day_number: index + 1,
      title: template[0],
      description: `Day ${index + 1} ${focusArea.toLowerCase()} goal: ${template[0].toLowerCase()}.`,
      task_type: template[1],
      action_path: template[2],
      estimated_minutes: template[3] + effortAdjustment,
      status: index === 0 ? "active" : "upcoming",
      completed_at: null,
    };
  });
}

export function generateStudyPlan(input) {
  const normalized = normalizeStudyPlanInput(input);
  return {
    plan: {
      duration_days: normalized.durationDays,
      focus_area: normalized.focusArea,
      status: "active",
      recommendation_snapshot: {
        readiness_score: normalized.readinessScore,
        dashboard_activity: input.dashboardActivity ?? null,
        interview_reports: input.interviewReports ?? null,
        scenario_results: input.scenarioResults ?? null,
      },
    },
    tasks: generateStudyTasks(normalized),
  };
}
