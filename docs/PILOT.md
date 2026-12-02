# Dex pilot and landing-page plan

## Pilot

Invite five people who already save links for a project, course, or research topic. Run the pilot for one week. Ask participants to use a topic they care about so returning to the collection has a real purpose.

**First session:** Open the pilot link, sign in with Google, create a collection, save one public link, and find it again through **Search Dex**. Aim for five minutes from opening the link to finding the item. A suggested collection name and a sample public URL on the landing page give people a starting point.

**Second visit:** Ask each participant to save another real link later that week. Ask two participants who already collaborate to share a root collection, accept the invitation from **Inbox**, and have both people add a link. Offer chat as an optional task for anyone with a supported provider key. A starter prompt is “Find the links I saved about [topic] and list the URLs.”

| Check                 | Pilot target                                                               |
| --------------------- | -------------------------------------------------------------------------- |
| First save and search | At least 4 of 5 complete both within five minutes, without live help       |
| Return use            | At least 3 of 5 come back on another day and save another link             |
| Collaboration         | One pair accepts an invitation and both save a link to the same collection |

Use a short end-of-session form or message to record time to first successful search, where the participant got stuck, and whether they’d use Dex again. Ask “What did you expect to happen next?” when a step fails. Keep a basic tally of return use and collaboration. The pilot can run with manual feedback.

## Before sharing the link

1. **Deploy the intended revision.** Select a specific `shrishti` commit and deploy matching web and API builds to the pilot environment. Record their URLs and the deployed SHA. The automatic release workflows target `main`. Run migrations and verify the Google OAuth callback matches the pilot API origin.
2. **Make access work on the first visit.** A new account defaults to `waitlist`, and `WAITLIST_ENABLED=false` alone leaves the production frontend gate in place. For a fresh participant to get straight in, implement a server-side pilot enrollment rule that activates invited, verified Google accounts on first sign-in. For an early test using the existing approval flow, have the testers sign in and get approved before the timed trial. That path requires an earlier visit, so it cannot validate first-visit access.
3. **Keep the save step reachable.** The welcome screen depends on the account having zero collections. Creating the first collection refreshes those counts and can dismiss the welcome screen before its add-link step. Keep the next step visible or take the person directly to the new collection with the link field in view. The current fallback is to open the new collection from the sidebar.
4. **Try the exact link in a fresh browser.** Use a fresh Google account included in the pilot. Start at the public page on mobile and desktop, confirm sign-in reaches the dashboard, then create a collection, save a sample URL, and find it by title. Confirm a second visit preserves the collection and that another tester can accept an invitation. Check the server Groq key and quota if saving a link fails. Keep a contact method visible for access and save problems.

## Landing page

Turn the existing public `/` route into a short product page with the Google sign-in action in the hero. Preserve the logged-in dashboard redirect and give waitlisted visitors a status that reflects the selected enrollment mode.

| Section                | Proposed copy or content                                                                                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero headline          | **Save useful links. Find them when you need them.**                                                                                                                                                       |
| Hero description       | “Put links for a project in one collection. Dex adds a short summary and tags so you can find them later.”                                                                                                 |
| Primary action         | **Continue with Google** for participants who can enter immediately. If approval is required after sign-in, use **Request pilot access** and explain what happens next.                                    |
| Product preview        | Show an actual collection with two or three public links, visible summaries and tags, and the Search Dex control. Use sample data in the screenshot.                                                       |
| First-use instructions | **Create a collection → Paste a link → Find it with Search Dex.** Include the copyable URL `https://example.com/` and a collection name such as “Weekend reading.” Suggest searching for “Example Domain.” |
| Sharing                | “Invite another Dex user to a project collection. They can accept from Inbox and add links too.”                                                                                                           |
| Help                   | Show the pilot contact and explain how to return after access approval when the waitlist is enabled.                                                                                                       |

The first screen should explain what Dex saves and put the sign-in action within reach on a phone. Keep the browser extension, provider-key chat, and MCP in a short help section or show them after the first save. Mention the provider key where chat is introduced. Use the dashboard link field as the primary save path so the pilot starts in a browser tab with Google sign-in and a URL.

The landing page and first-run changes are planned work. The current public page is the Google sign-in and waitlist screen.
