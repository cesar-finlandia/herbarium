import type { ModuleContext, ProviderFactory, ProviderImpl } from "@fp/contract";
import { inviteMember } from "./op-invite-member.js";
import { acceptInvitation } from "./op-accept-invitation.js";
import { removeMember } from "./op-remove-member.js";
import { postComment } from "./op-post-comment.js";
import { removeComment } from "./op-remove-comment.js";
import { suggestSpecies } from "./op-suggest-species.js";
import { validateRecord } from "./op-validate-record.js";
import { activityTimeline } from "./op-activity-timeline.js";
import { shareScope } from "./op-share-scope.js";
import { circleCount } from "./op-circle-count.js";
import { publishRecord } from "./op-publish-record.js";
import { withdrawShared } from "./op-withdraw-shared.js";
import { listShared } from "./op-list-shared.js";
import { readShared } from "./op-read-shared.js";
import { listCircles, rememberCircle } from "./op-joined-circles.js";

export const provider: ProviderFactory = (ctx: ModuleContext): ProviderImpl => ({
  operations: {
    invite_member: (input, invocation) => inviteMember(invocation ?? ctx, input as never),
    accept_invitation: (input, invocation) => acceptInvitation(invocation ?? ctx, input as never),
    remove_member: (input, invocation) => removeMember(invocation ?? ctx, input as never),
    post_comment: (input, invocation) => postComment(invocation ?? ctx, input as never),
    remove_comment: (input, invocation) => removeComment(invocation ?? ctx, input as never),
    suggest_species: (input, invocation) => suggestSpecies(invocation ?? ctx, input as never),
    validate_record: (input, invocation) => validateRecord(invocation ?? ctx, input as never),
    activity_timeline: (input, invocation) => activityTimeline(invocation ?? ctx, input as never),
    share_scope: (input, invocation) => shareScope(invocation ?? ctx, input as never),
    circle_count: (input, invocation) => circleCount(invocation ?? ctx, input as never),
    publish_record: (input, invocation) => publishRecord(invocation ?? ctx, input as never),
    withdraw_shared: (input, invocation) => withdrawShared(invocation ?? ctx, input as never),
    list_shared: (input, invocation) => listShared(invocation ?? ctx, input as never),
    read_shared: (input, invocation) => readShared(invocation ?? ctx, input as never),
    remember_circle: (input, invocation) => rememberCircle(invocation ?? ctx, input as never),
    list_circles: (input, invocation) => listCircles(invocation ?? ctx, input as never),
  },
});
