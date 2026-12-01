import { db } from "~/db/client";
import { user as userTable } from "~/db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { sendWaitlistApprovedEmail } from "~/services/utils/waitlist/mailer";
import { DomainError, invalidInput } from "~/services/errors";

export type WaitlistErrorDetails = {
  /** Approval events named emails with no matching user. */
  WAITLIST_USER_NOT_FOUND: { emails: string[] };
};

const approvalEventsSchema = z.array(
  z.object({
    name: z.string().min(1),
    email: z.string().min(1),
    approve: z.boolean().nullish().transform(Boolean),
  }),
);

type WaitlistApprovalEvent = z.infer<typeof approvalEventsSchema>[number];

/** Validates a webhook body as approval events, or throws `INVALID_INPUT`. */
export function parseApprovalEvents(body: unknown): WaitlistApprovalEvent[] {
  const parsed = approvalEventsSchema.safeParse(body);
  if (!parsed.success) {
    throw invalidInput("Expected a list of events, each with a name and email");
  }
  return parsed.data;
}

export class WaitlistService {
  /**
   * Process multiple waitlist approval events in a batch
   */
  async processApprovals(events: WaitlistApprovalEvent[]) {
    // Fetch all users in parallel
    const userQueries = events.map((event) =>
      db.query.user.findFirst({
        where: (user, { eq }) => eq(user.email, event.email),
      }),
    );
    const users = await Promise.all(userQueries);

    // Check if all users exist
    const missingUsers = events.filter((event, index) => !users[index]);
    if (missingUsers.length > 0) {
      const emails = missingUsers.map((e) => e.email);
      throw new DomainError(
        "not_found",
        "WAITLIST_USER_NOT_FOUND",
        `Some users not found: ${emails.join(", ")}`,
        { details: { emails } },
      );
    }

    // Perform all updates in a transaction
    await db.transaction(async (tx) => {
      const updatePromises = events.map((event, index) => {
        const user = users[index];
        if (!user) return Promise.resolve();

        return tx
          .update(userTable)
          .set({ status: event.approve ? "active" : "waitlist" })
          .where(eq(userTable.id, user.id));
      });

      await Promise.all(updatePromises);
    });

    // Send all approval emails in parallel
    const emailPromises = events
      .filter((event) => event.approve)
      .map((event) => sendWaitlistApprovedEmail(event.name, event.email));

    await Promise.all(emailPromises);

    return {
      processed: events.length,
      approved: events.filter((e) => e.approve).length,
      rejected: events.filter((e) => !e.approve).length,
    };
  }

  /**
   * Approve a single user from the waitlist
   */
  async approveUser(email: string, name: string) {
    return this.processApprovals([{ email, name, approve: true }]);
  }

  /**
   * Reject a single user from the waitlist
   */
  async rejectUser(email: string, name: string) {
    return this.processApprovals([{ email, name, approve: false }]);
  }
}

export const waitlistService = new WaitlistService();
