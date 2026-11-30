import type { z } from "zod";
import type { Result } from "@fp/kernel";
import type { ModuleContract, OperationSpec } from "./module-contract.js";
import type { CallEnvelope, Transport } from "./module-envelope.js";

export type ModuleClient<C extends ModuleContract> = {
  readonly [K in keyof C["operations"] & string]: (
    input: z.input<C["operations"][K]["input"]>,
  ) => Promise<Result<z.output<C["operations"][K]["output"]>>>;
};

export interface ClientBinding {
  callerModule: string;
  transport: Transport;
  envelopeFor(
    provider: string,
    operation: string,
    expectedVersion: string,
    idempotencyKey: string | null,
  ): Promise<CallEnvelope>;
}

export function createModuleClient<C extends ModuleContract>(contract: C, binding: ClientBinding): ModuleClient<C> {
  const operations = contract.operations as Record<string, OperationSpec>;

  return new Proxy({} as ModuleClient<C>, {
    get(_target, property) {
      if (typeof property !== "string") return undefined;
      const spec = operations[property];
      if (!spec) return undefined;
      return async (input: unknown) => {
        const provisional = await binding.envelopeFor(contract.module, property, contract.version, null);
        let idempotencyKey: string | null = null;
        if (spec.idempotency.kind === "key" && spec.idempotency.fields.length > 0) {
          const fields = (input as Record<string, unknown>) ?? {};
          const values = spec.idempotency.fields.map((field) => String(fields[field]));
          idempotencyKey = `${provisional.runId}|${contract.module}.${property}|${values.join("|")}`;
        }
        const envelope =
          idempotencyKey === null
            ? provisional
            : { ...provisional, idempotencyKey };
        return binding.transport.call(envelope, input);
      };
    },
  });
}
