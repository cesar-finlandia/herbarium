// The circle invitation mail carries the join link; no platform membership is
// created for the invited address. Run from the repository root:
// pnpm product verify vitest apps/herbarium/test/host/events.test.ts --expect 3
import { describe, expect, it } from "vitest";
import { INVITATION_SUBJECT, handleCircleInvitation } from "../../src/server/events.js";
import type { InvitationPort } from "../../src/server/events.js";

const PAYLOAD = { invitationId: "inv-1", dayLogId: "dl-1", email: "friend@example.test" };
const TENANT = "ten_abcdefghij1234";
const APP = "https://app.example.test";

describe("herbarium circle invitation mail", () => {
  it("the mail goes to the invited address with the subject and the join link", async () => {
    const sent: { to: string; subject: string; text: string }[] = [];
    const deps: InvitationPort = {
      send: async (to, subject, text) => {
        sent.push({ to, subject, text });
        return { status: "ok" };
      },
    };
    const answer = await handleCircleInvitation(deps, TENANT, APP, PAYLOAD);
    expect(answer).toEqual({ status: "ok" });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe("friend@example.test");
    expect(sent[0]?.subject).toBe(INVITATION_SUBJECT);
    expect(sent[0]?.subject).toBe("You are invited to an outing");
    expect(sent[0]?.text).toContain(`${APP}/login`);
    expect(sent[0]?.text).toContain(`${APP}/dashboard/circle/join?`);
  });

  it("the link names the account, the day-log and the invitation", async () => {
    let text = "";
    const deps: InvitationPort = {
      send: async (_to, _subject, body) => {
        text = body;
        return { status: "ok" };
      },
    };
    await handleCircleInvitation(deps, TENANT, APP, PAYLOAD);
    const link = `${APP}/dashboard/circle/join?circle=${encodeURIComponent(TENANT)}&dayLog=${encodeURIComponent("dl-1")}&invitation=${encodeURIComponent("inv-1")}`;
    expect(text).toContain(link);
  });

  it("a send error is returned", async () => {
    const deps: InvitationPort = {
      send: async () => ({ status: "error" }),
    };
    expect(await handleCircleInvitation(deps, TENANT, APP, PAYLOAD)).toEqual({ status: "error" });
  });
});
