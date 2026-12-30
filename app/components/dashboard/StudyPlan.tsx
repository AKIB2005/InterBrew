"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";

type StudyTask = {
  id: string;
  day_number: number;
  title: string;
  description: string;
  task_type: string;
  action_path: string;
  estimated_minutes: number;
  status: "completed" | "active" | "upcoming";
};

type StudyPlan = {
  id: string;
  duration_days: number;
  focus_area: string;
};

const FOCUS_AREAS = ["Balanced", "Collections", "Scenarios", "Challenges", "Mock Interviews"];

export default function StudyPlan() {
  const router = useRouter();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [duration, setDuration] = useState(7);
  const [focus, setFocus] = useState("Balanced");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  async function authorizedFetch(url: string, init: RequestInit = {}) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("Please sign in to use study plans.");
    return fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
        ...(init.headers ?? {}),
      },
    });
  }

  useEffect(() => {
    let cancelled = false;
    async function loadInitialPlan() {
      try {
        const response = await authorizedFetch("/api/study-plans");
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not load study plan.");
        if (!cancelled) {
          setPlan(body.plan);
          setTasks(body.tasks ?? []);
          if (body.plan) {
            setDuration(body.plan.duration_days);
            setFocus(body.plan.focus_area);
          }
        }
      } catch (caught) {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "Could not load study plan.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadInitialPlan();
    return () => {
      cancelled = true;
    };
  }, []);

  async function generatePlan() {
    setGenerating(true);
    setError("");
    try {
      const response = await authorizedFetch("/api/study-plans", {
        method: "POST",
        body: JSON.stringify({ durationDays: duration, focusArea: focus }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not generate study plan.");
      setPlan(body.plan);
      setTasks(body.tasks ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not generate study plan.");
    } finally {
      setGenerating(false);
    }
  }

  async function updateTask(task: StudyTask, status: StudyTask["status"]) {
    setError("");
    try {
      const response = await authorizedFetch("/api/study-plans", {
        method: "PATCH",
        body: JSON.stringify({ taskId: task.id, status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not update task.");
      setTasks((current) => current.map((item) => item.id === task.id ? body.task : item));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update task.");
    }
  }

  return (
    <div className="dash-fade-up rounded-2xl border border-white/10 bg-[#111214] px-6 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Personalized Study Plan</h2>
          <p className="mt-0.5 text-xs text-zinc-500">Tasks based on your progress and weak areas</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={duration}
            onChange={(event) => setDuration(Number(event.target.value))}
            className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-200"
            aria-label="Plan duration"
          >
            {[3, 7, 14, 30].map((days) => <option key={days} value={days}>{days} days</option>)}
          </select>
          <select
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-200"
            aria-label="Plan focus"
          >
            {FOCUS_AREAS.map((area) => <option key={area} value={area}>{area}</option>)}
          </select>
          <button
            onClick={generatePlan}
            disabled={generating}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 disabled:opacity-50"
          >
            {generating ? "Generating..." : plan ? "Regenerate" : "Generate plan"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-5 h-24 animate-pulse rounded-xl bg-white/5" />
      ) : !plan || tasks.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-white/10 px-4 py-8 text-center">
          <p className="text-sm text-zinc-400">No study plan yet.</p>
          <p className="mt-1 text-xs text-zinc-600">Choose a duration and focus, then generate your first plan.</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-2">
          {tasks.map((task) => (
            <div
              key={task.id}
              className={`flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center ${
                task.status === "completed"
                  ? "border-emerald-500/20 bg-emerald-500/5"
                  : task.status === "active"
                    ? "border-cyan-500/30 bg-cyan-500/5"
                    : "border-white/8 bg-white/[0.02]"
              }`}
            >
              <div className="min-w-16 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                Day {task.day_number}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-zinc-200">{task.title}</span>
                  <span className="text-[10px] uppercase text-zinc-600">{task.status}</span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500">{task.estimated_minutes} min</p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => router.push(task.action_path)}
                  className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
                >
                  Open
                </button>
                {task.status !== "completed" && (
                  <button
                    onClick={() => updateTask(task, "completed")}
                    className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300 hover:bg-emerald-500/10"
                  >
                    Complete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
