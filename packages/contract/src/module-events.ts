import type { Result } from "@fp/kernel";
import type { CallEnvelope } from "./module-envelope.js";

export interface EventDelivery {
  fromModule: string;
  event: string;
  toModule: string;
  payload: unknown;
  envelope: CallEnvelope;
}

export interface EventSink {
  deliver(delivery: EventDelivery, handler: (payload: unknown) => Promise<Result<void>>): Promise<Result<void>>;
}

export const inMemoryEventSink: EventSink = {
  deliver: async (delivery, handler) => handler(structuredClone(delivery.payload)),
};
