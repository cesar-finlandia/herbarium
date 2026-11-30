import { z } from 'zod';
// node:fs is loaded lazily inside loadDashboard (a build/test-time helper) so the static
// import graph of this module stays Workers-safe (DP-LL-PROFILE LLP-05).

export interface Dashboard {
  title: string;
  panels: { title: string; query: string; visualization: 'timeseries' | 'stat' | 'table' | 'bar' }[];
}

const zPanel = z.object({
  title: z.string().min(1),
  query: z.string().min(1),
  visualization: z.enum(['timeseries', 'stat', 'table', 'bar']),
});

const zDashboard = z.object({
  title: z.string().min(1),
  panels: z.array(zPanel),
});

export async function loadDashboard(path: string): Promise<Dashboard> {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(path, 'utf-8');
  const json = JSON.parse(raw) as unknown;
  const parsed = zDashboard.safeParse(json);
  if (!parsed.success) {
    throw new Error('invalid dashboard: ' + parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '));
  }
  return parsed.data as Dashboard;
}

export const DASHBOARD_PATHS: Record<string, string> = {
  slo: 'packages/observability/dashboards/slo.json',
  funnel: 'packages/observability/dashboards/funnel.json',
  economics: 'packages/observability/dashboards/economics.json',
  ops: 'packages/observability/dashboards/ops.json',
} as const;
