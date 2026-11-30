import type { SloStatus } from './slo.js';

// Finite paging set PGOV-SOLO-02, max 12
export const ALERT_INVENTORY: { alertId: string; condition: string; posture: 'auto_heal' | 'degrade' | 'page'; writtenResponse: string }[] = [
  {
    alertId: 'slo.burn',
    condition: 'any SLO burnRate > 2.0 AND errorBudgetRemaining < 0.5 for 5 minutes',
    posture: 'page',
    writtenResponse:
      'Check SLO dashboard, error budget burn, inspect logs for failing component, consider kill switch via AdminApi.controls.killSwitch, roll back recent release if regression detected.',
  },
  {
    alertId: 'queue.depth.high',
    condition: 'queue.depth > 1000 per product for 60s',
    posture: 'page',
    writtenResponse: 'Scale worker concurrency per RunConfig, inspect DurableEngine queueDepth, if sustained drain oldest jobs.',
  },
  {
    alertId: 'queue.age.high',
    condition: 'queue.age_ms p95 > 300000 for 5 minutes',
    posture: 'page',
    writtenResponse: 'Inspect worker saturation, autoscale worker, check for stuck runs via RunOrchestrator.listRuns.',
  },
  {
    alertId: 'worker.saturation.high',
    condition: 'worker.saturation > 0.9 for 300s',
    posture: 'degrade',
    writtenResponse: 'Autoscale or throttle light tasks, review concurrency class distribution.',
  },
  {
    alertId: 'provider.failure.spike',
    condition: 'provider.failure rate > 0.05 over 5 minutes',
    posture: 'degrade',
    writtenResponse: 'Check provider status, circuitState, fallback provider health, consider circuit reset via AdminApi.controls.resetCircuit.',
  },
  {
    alertId: 'budget.rejected.spike',
    condition: 'budget.rejected rate > 10 per minute',
    posture: 'degrade',
    writtenResponse: 'Inspect BudgetAuthority and per-tenant quotas, check for abuse or misconfigured cost envelope.',
  },
  {
    alertId: 'http.error_rate',
    condition: 'http.request.duration_ms 5xx rate > 0.05 for 5 minutes',
    posture: 'page',
    writtenResponse: 'Inspect API logs, trace spans, rollback if recent deploy correlates.',
  },
  {
    alertId: 'negative.margin',
    condition: 'marginPerTenant < 0 for any tenant in current month',
    posture: 'degrade',
    writtenResponse: 'Review tenant cost and pricing plan, escalate to operator health overview.',
  },
  {
    alertId: 'login.verification.collapse',
    condition: 'login email verification success rate < 0.5 over 30 minutes with at least 20 attempts (measured by the login verification_watch task)',
    posture: 'page',
    writtenResponse: 'Open the login runbook, procedure "email provider outage": check the mail provider status and the sender authentication; if mail cannot be fixed within the hour, tell users to use a passkey or Google; set login.kill.email only if the provider is sending wrong mail.',
  },
];

if (ALERT_INVENTORY.length > 12) throw new Error('ALERT_INVENTORY exceeds max 12');

export function evaluateAlerts(
  statuses: SloStatus[],
  metrics: {
    queueDepth: number;
    queueAge: number;
    workerSaturation: number;
    providerFailureRate: number;
    budgetRejectedRate: number;
    http5xxRate: number;
    negativeMargin: boolean;
    loginVerifyAttempts?: number;
    loginVerifySuccessRate?: number;
  },
): { alertId: string; firing: boolean }[] {
  return ALERT_INVENTORY.map((a) => {
    let firing = false;
    switch (a.alertId) {
      case 'slo.burn':
        firing = statuses.some((s) => s.burnRate > 2.0 && s.errorBudgetRemaining < 0.5);
        break;
      case 'queue.depth.high':
        firing = metrics.queueDepth > 1000;
        break;
      case 'queue.age.high':
        firing = metrics.queueAge > 300000;
        break;
      case 'worker.saturation.high':
        firing = metrics.workerSaturation > 0.9;
        break;
      case 'provider.failure.spike':
        firing = metrics.providerFailureRate > 0.05;
        break;
      case 'budget.rejected.spike':
        firing = metrics.budgetRejectedRate > 10;
        break;
      case 'http.error_rate':
        firing = metrics.http5xxRate > 0.05;
        break;
      case 'negative.margin':
        firing = metrics.negativeMargin === true;
        break;
      case 'login.verification.collapse':
        firing = (metrics.loginVerifyAttempts ?? 0) >= 20 && (metrics.loginVerifySuccessRate ?? 1) < 0.5;
        break;
      default:
        firing = false;
    }
    return { alertId: a.alertId, firing };
  });
}

export function isPagingAlert(alertId: string): boolean {
  return ALERT_INVENTORY.find((a) => a.alertId === alertId)?.posture === 'page';
}
