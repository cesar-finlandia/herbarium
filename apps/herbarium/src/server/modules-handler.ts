// The handler of POST /api/modules/[module]/[operation] (DP-APP-HOST §5.7): the server host. (A route module may export
// only route handlers, so the handler lives here and the route file wires it.)
//
// The route reads the platform session from the request cookie (no session gives 401
// with `auth.signed_out`), builds the server base context for the tenant of the session,
// and calls the operation through `host.client(caller, contract)`. The caller arrives
// in the `x-fp-caller` header the browser host sets to the local module that declares
// consuming the operation (C-006 §2); it defaults to `web`, an unknown caller gives
// 400, and the host's own edge check still refuses an undeclared edge with 403 `operator` is true
// when the session has the role `owner` or `admin` of the platform tenant named by
// `HERBARIUM_OPERATOR_TENANT`; the operator guard refuses operator operations to
// everyone else with 403. Answers carry the `Result` as JSON: 200 for ok, 400 for
// validation, 403 for authorization, 404 for not_found, 409 for conflict, 502 for
// upstream_unavailable, 500 otherwise.
import type { Result } from "@fp/kernel";
import type { ProductContext } from "@fp/contract";
import { CONTRACTS } from "../../../../products/herbarium/src/compose.js";
import { authorize, memberAllowed } from "./authorize.js";
import { createServerHost } from "./server-host.js";
import { handleCircleInvitation } from "./events.js";
import type { InvitationPayload } from "./events.js";
import type { PlatformSession } from "./session.js";

export interface ModulesRouteDeps {
  session: (req: Request) => Promise<PlatformSession | null>;
  base: (tenantId: string, principalId: string | null, config: Record<string, unknown>) => ProductContext<unknown>;
  operatorTenant: string | undefined;
  send: (to: string, subject: string, text: string) => Promise<{ status: "ok" | "error" }>;
}

function statusFor(errorClass: string): number {
  switch (errorClass) {
    case "validation":
      return 400;
    case "authorization":
      return 403;
    case "not_found":
      return 404;
    case "conflict":
      return 409;
    case "upstream_unavailable":
      return 502;
    default:
      return 500;
  }
}

function forbidden(module: string, operation: string): Response {
  return Response.json(
    {
      status: "error",
      error: {
        class: "authorization",
        code: "module.forbidden",
        userMessage: "You are not allowed to do that.",
        operatorDetail: `modules route: non-operator called ${module}.${operation}`,
        retryable: false,
      },
    },
    { status: 403 },
  );
}

export async function handleModulesRequest(
  req: Request,
  params: { module: string; operation: string },
  deps: ModulesRouteDeps,
): Promise<Response> {
  const found = await deps.session(req);
  if (found === null) {
    return Response.json({ status: "error", error: { code: "auth.signed_out" } }, { status: 401 });
  }
  const contract = CONTRACTS[params.module];
  const spec = contract?.operations[params.operation];
  if (contract === undefined || spec === undefined) {
    return Response.json(
      {
        status: "error",
        error: {
          class: "not_found",
          code: "module.unknown_module",
          userMessage: "That module does not exist.",
          operatorDetail: `modules route: unknown ${params.module}.${params.operation}`,
          retryable: false,
        },
      },
      { status: 404 },
    );
  }
  const rawCaller = req.headers.get("x-fp-caller") ?? "web";
  if (CONTRACTS[rawCaller] === undefined) {
    return Response.json(
      {
        status: "error",
        error: {
          class: "validation",
          code: "module.unknown_caller",
          userMessage: "The request is not valid.",
          operatorDetail: `modules route: unknown caller ${rawCaller}`,
          retryable: false,
        },
      },
      { status: 400 },
    );
  }
  const operator =
    deps.operatorTenant !== undefined &&
    found.memberships.some(
      (entry) => entry.tenantId === deps.operatorTenant && (entry.role === "owner" || entry.role === "admin"),
    );
  if (!authorize(operator)({ module: params.module, operation: params.operation }, "")) {
    return forbidden(params.module, params.operation);
  }
  // The call acts on the requested account when it names one the caller is not
  // a member of, so the role of the acted-on account decides. A caller outside
  // the account may call only the nine circle operations above.
  const foreign = typeof found.requested === "string" && found.requested !== "" && found.requested !== found.tenantId;
  let tenant: string;
  let role: string;
  if (foreign) {
    if (!/^ten_[0-9a-z]{10,40}$/.test(found.requested as string)) {
      return forbidden(params.module, params.operation);
    }
    tenant = found.requested as string;
    role = "none";
  } else {
    tenant = found.tenantId;
    role = found.memberships.find((entry) => entry.tenantId === found.tenantId)?.role ?? "none";
  }
  if (!memberAllowed(params.module, params.operation, role)) {
    return forbidden(params.module, params.operation);
  }
  let input: unknown;
  try {
    input = (await req.json()) as { input?: unknown };
    input = (input as { input?: unknown }).input;
  } catch {
    return Response.json(
      {
        status: "error",
        error: {
          class: "validation",
          code: "module.invalid_input",
          userMessage: "The request body is not valid.",
          operatorDetail: `modules route: ${params.module}.${params.operation} body is not JSON`,
          retryable: false,
        },
      },
      { status: 400 },
    );
  }
  const base = deps.base(tenant, found.principalId, {
    principal_name: found.displayName,
    principal_email: found.email,
    principal_role: role,
  });
  const host = createServerHost({
    base,
    operator,
    onEvent: async (name, payload) => {
      if (name !== "circle.invitation_created") return;
      const appUrl = process.env.HERBARIUM_APP_URL || new URL(req.url).origin;
      const answer = await handleCircleInvitation(
        { send: (to, subject, text) => deps.send(to, subject, text) },
        tenant,
        appUrl,
        payload as InvitationPayload,
      );
      if (answer.status === "error") {
        base.log.warn("circle invitation notification failed", { event: name });
      }
    },
  });
  const client = host.client(rawCaller, contract) as unknown as Record<string, (input: unknown) => Promise<Result<unknown>>>;
  const operation = client[params.operation];
  if (typeof operation !== "function") {
    return Response.json(
      {
        status: "error",
        error: {
          class: "not_found",
          code: "module.unknown_module",
          userMessage: "That module does not exist.",
          operatorDetail: `modules route: unknown ${params.module}.${params.operation}`,
          retryable: false,
        },
      },
      { status: 404 },
    );
  }
  const result = await operation(input);
  if (result.status === "error") {
    return Response.json(result, { status: statusFor(result.error.class) });
  }
  return Response.json(result, { status: 200 });
}
