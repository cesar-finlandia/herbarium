// apps/herbarium/src/server/events.ts — the circle invitation mail.
//
// An invited person is not made a platform member: the mail carries a join link
// to the inviting account's circle, and the person signs up like anyone else,
// then opens the link to join. The answer is ok, or error when the mail fails.
export interface InvitationPort {
  send(to: string, subject: string, text: string): Promise<{ status: "ok" | "error" }>;
}

export interface InvitationPayload {
  invitationId: string;
  dayLogId: string;
  email: string;
}

export const INVITATION_SUBJECT = "You are invited to an outing";

function joinLink(appUrl: string, tenantId: string, payload: InvitationPayload): string {
  const query =
    `circle=${encodeURIComponent(tenantId)}` +
    `&dayLog=${encodeURIComponent(payload.dayLogId)}` +
    `&invitation=${encodeURIComponent(payload.invitationId)}`;
  return `${appUrl}/dashboard/circle/join?${query}`;
}

export async function handleCircleInvitation(
  deps: InvitationPort,
  tenantId: string,
  appUrl: string,
  payload: InvitationPayload,
): Promise<{ status: "ok" | "error" }> {
  const link = joinLink(appUrl, tenantId, payload);
  return deps.send(
    payload.email,
    INVITATION_SUBJECT,
    `You are invited to an outing in Herbarium.\n\n1. Sign up or sign in with this email address: ${appUrl}/login\n2. Then open this link to join: ${link}`,
  );
}
