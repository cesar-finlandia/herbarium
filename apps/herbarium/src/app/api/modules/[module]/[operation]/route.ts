// Route POST /api/modules/[module]/[operation] (DP-APP-HOST §5.7): wires the handler of `server/modules-handler.ts` to the
// platform data layer: the platform Postgres base and the platform mail. No platform
// membership is created for an invited person. An anonymous session still gets 401 `auth.signed_out`.
import { getServerData } from "../../../../../server/data-layer.js";
import { handleModulesRequest } from "../../../../../server/modules-handler.js";
import { resolvePlatformSession } from "../../../../../server/session.js";


export async function POST(req: Request, _ctx: { params: Promise<{ module: string; operation: string }> }): Promise<Response> {
  // The request answers through `handleModulesRequest` with the platform Postgres
  // base and the platform mail. An anonymous session still gets 401 `auth.signed_out`.
  const params = await _ctx.params;
  const composed = await getServerData();
  return handleModulesRequest(req, params, {
    session: (r) => resolvePlatformSession(r),
    base: (tenantId, principalId, config) => composed.base(tenantId, principalId, config),
    operatorTenant: composed.operatorTenant,
    send: (to, subject, text) => composed.send(to, subject, text),
  });
}
