// @fp/chassis events — envelope + widening
import { z } from "zod";
import type { Result } from "@fp/kernel";
import { ok, err, makeError } from "@fp/kernel";

export interface EventEnvelope {
  stepId: string;
  status: 'started' | 'progress' | 'completed' | 'failed' | 'degraded';
  payload: unknown;
  timestamp: string;
  sequence: number;
  degraded: boolean;
}

// .passthrough() allows RUN to add runId/tenantId/traceId without breaking chassis validation (CHA-03)
const EventEnvelopeSchema = z.object({
  stepId: z.string().min(1),
  status: z.enum(['started', 'progress', 'completed', 'failed', 'degraded']),
  payload: z.unknown(),
  timestamp: z.string().datetime(),
  sequence: z.number().int().min(1),
  degraded: z.boolean()
}).passthrough();

export function validateEventEnvelope(value: unknown): Result<EventEnvelope> {
  const parsed = EventEnvelopeSchema.passthrough().safeParse(value);
  if (parsed.success) {
    return ok(parsed.data as EventEnvelope);
  }
  const issues = parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message);
  return err(makeError({
    class: 'validation',
    code: 'chassis.invalid_envelope',
    userMessage: 'Invalid event envelope.',
    operatorDetail: 'validateEventEnvelope: ' + issues.join('; '),
    retryable: false
  }));
}
