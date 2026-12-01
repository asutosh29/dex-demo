import type { App } from "~/app";
import { trpcMutation } from "./trpc";

/**
 * Makes `member` a member of the owner's root collection the way the web app
 * does: the owner invites, the member accepts.
 */
export async function shareCollection(
  app: App,
  ownerHeaders: Headers,
  member: { user: { id: string }; headers: Headers },
  collectionId: string,
  role: "member" | "admin" = "member",
) {
  const invitation = await trpcMutation<{ id: string }>(
    app,
    ownerHeaders,
    "invitations.create",
    { collectionId, userId: member.user.id, role },
  );
  await trpcMutation(app, member.headers, "invitations.accept", {
    invitationId: invitation.id,
  });
}
