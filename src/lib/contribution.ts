import type {
  ContributionOverride,
  Profile,
  ProjectTask,
  TaskRoleType,
} from '../types/vantage';

const ROLE_MULTIPLIERS: Record<TaskRoleType, number> = {
  'Owner / Lead': 1.35,
  'Core Contributor': 1.15,
  'Reviewer / QA': 1.0,
  'Design / Docs': 1.05,
};

export interface ContributorBreakdown {
  userId: string;
  profile?: Profile;
  completedTasks: number;
  verifiedTasks: number;
  rawPoints: number;
  calculatedPct: number;
  finalPct: number;
  isOverridden: boolean;
  overrideNote?: string;
}

function sanitizeWeight(weight: number): number {
  if (!Number.isFinite(weight)) return 1;
  return Math.min(5, Math.max(1, weight));
}

function clampOverridePct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  const clamped = Math.min(100, Math.max(0, pct));
  return Math.round(clamped * 10) / 10;
}

/**
 * High-end Weighted Contribution Calculator:
 *   Task Score = Weight (1..5) * RoleMultiplier * LaunchCriticalBonus * VerificationMultiplier
 * Uses largest-remainder (Hamilton) distribution in tenths of a percent so
 * calculatedPct sums to 100.0% when totalRaw > 0.
 * Supports sole-admin manual percentage overrides.
 */
export function calculateProjectContributions(
  tasks: ProjectTask[],
  profiles: Profile[],
  overrides: ContributionOverride[],
  projectId: string
): ContributorBreakdown[] {
  const doneTasks = tasks.filter((t) => t.project_id === projectId && t.is_done && t.assigned_to);
  const projectOverrides = overrides.filter((o) => o.project_id === projectId);

  const byUser = new Map<
    string,
    { completed: number; verified: number; rawPoints: number }
  >();

  for (const task of doneTasks) {
    const uid = task.assigned_to!;
    const weight = sanitizeWeight(task.weight);
    const roleMult = ROLE_MULTIPLIERS[task.role_type] ?? 1.0;
    const criticalBonus = task.is_launch_critical ? 1.25 : 1.0;
    const verifiedBonus = task.verified_by_admin ? 1.15 : 1.0;
    const pts = weight * 10 * roleMult * criticalBonus * verifiedBonus;

    const current = byUser.get(uid) ?? { completed: 0, verified: 0, rawPoints: 0 };
    current.completed += 1;
    if (task.verified_by_admin) current.verified += 1;
    current.rawPoints += pts;
    byUser.set(uid, current);
  }

  // Ensure users who only have an admin override still appear
  for (const ov of projectOverrides) {
    if (!byUser.has(ov.user_id)) {
      byUser.set(ov.user_id, { completed: 0, verified: 0, rawPoints: 0 });
    }
  }

  const entries = Array.from(byUser.entries());
  const totalRaw = entries.reduce((sum, [, v]) => sum + v.rawPoints, 0);

  const calculatedTenthsByUser = new Map<string, number>();
  if (totalRaw > 0) {
    const allocations = entries.map(([userId, stats]) => {
      const exactTenths = (stats.rawPoints / totalRaw) * 1000;
      const floorTenths = Math.floor(exactTenths);
      return {
        userId,
        rawPoints: stats.rawPoints,
        floorTenths,
        remainder: exactTenths - floorTenths,
      };
    });

    const allocatedSum = allocations.reduce((sum, a) => sum + a.floorTenths, 0);
    let remaining = 1000 - allocatedSum;

    const byRemainder = [...allocations].sort(
      (a, b) =>
        b.remainder - a.remainder ||
        b.rawPoints - a.rawPoints ||
        a.userId.localeCompare(b.userId)
    );

    for (const item of byRemainder) {
      if (remaining <= 0) break;
      item.floorTenths += 1;
      remaining -= 1;
    }

    for (const item of allocations) {
      calculatedTenthsByUser.set(item.userId, item.floorTenths);
    }
  }

  const rows: ContributorBreakdown[] = [];
  for (const [userId, stats] of entries) {
    const calculatedPct = (calculatedTenthsByUser.get(userId) ?? 0) / 10;
    const ov = projectOverrides.find((o) => o.user_id === userId);
    rows.push({
      userId,
      profile: profiles.find((p) => p.id === userId),
      completedTasks: stats.completed,
      verifiedTasks: stats.verified,
      rawPoints: Math.round(stats.rawPoints),
      calculatedPct,
      finalPct: ov ? clampOverridePct(ov.override_pct) : calculatedPct,
      isOverridden: Boolean(ov),
      overrideNote: ov?.note,
    });
  }

  return rows.sort((a, b) => b.finalPct - a.finalPct || b.rawPoints - a.rawPoints);
}

export function calculateProjectProgress(tasks: ProjectTask[], projectId: string): number {
  const projectTasks = tasks.filter((t) => t.project_id === projectId);
  if (projectTasks.length === 0) return 0;
  const totalWeight = projectTasks.reduce((s, t) => s + sanitizeWeight(t.weight), 0);
  const doneWeight = projectTasks
    .filter((t) => t.is_done)
    .reduce((s, t) => s + sanitizeWeight(t.weight), 0);
  return totalWeight > 0 ? Math.round((doneWeight / totalWeight) * 100) : 0;
}
