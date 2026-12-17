# Audit and cleanup: 8 Dec 2026

> Historical record. Defects, retest sub-runs, notifications and the Developer role were removed on 17 Dec 2026.

The workflow stays the same: run → fail → defect → fix → retest. These changes fix how it behaves at the edges, close permission holes, and cut UI clutter.

## The two reported problems

| Problem | Cause | Fix |
| --- | --- | --- |
| Saving the last case left the drawer open | "Save & next" only moved when there was another open case. Otherwise it stayed on the same case. | After the last case the button reads **Save & close**. It closes the drawer, and if every case in the run has a result it asks "Close the run now?". Logging a defect from a failed case also moves you on to the next case. |
| Defect fixed → retest fails → a run stays open forever | Nothing ever completed a retest sub-run. A failed retest reopened the defect, but its run stayed In progress. Closing or reopening a defect by hand while it waited for retest left an untested case in that run. | A retest run now **completes by itself** once every case has a result and no fix is waiting for a verdict. The next fix **reopens the same run**, so each routine run has one retest sub-run instead of a growing pile. Closing or reopening a defect by hand takes its case out of the queue. Runs already stuck open are cleaned up when the server starts. |

Related to the retest loop:
- You can't log a second defect on a case that already has an open one. Failing the retest reopens the existing defect instead.
- A queued retest case can't be removed while its fix is waiting for a verdict. Before, removing it left the defect stuck in "Ready for retest".
- Re-queuing a case for retest clears the comment and bug link from its previous attempt. The history keeps them.

## Backend fixes

**Data integrity**
- Case and defect numbers are taken under a row lock, so two people can't get the same number at the same time. A rename can no longer overwrite the counters (`@DynamicUpdate`). Defect numbers are now unique per project.
- If two requests try to create the same unique value at once (for example the same project key or tag), the second one now gets a "try again" message (409) instead of a server error (500).
- A null id in a run's case list now gets a validation error instead of a 500.
- Bulk edit is capped at 2,000 cases, and it fails if any of the given case ids don't exist.

**Permissions**
- Only the run's creator or a manager can change a run's team or add cases. Before, any tester could replace the team, which unassigned everyone else's cases.
- Retest runs reject manually added cases.
- Developers can't be put on run teams. They can't record results, so their cases blocked the run from closing.
- Deleting or reopening a run in an archived project is refused.
- A manager of a single project can no longer create global Test Manager accounts by inviting someone. New invited accounts are global Testers.
- Only a Super Admin can remove a developer from a project, the same rule as adding one.

**Stranded work**
- Removing a member takes them off the project's open runs, unassigns their untested cases, and unassigns their open defects so someone else can pick them up.
- Archiving a case removes its untested copies from open runs. Results already recorded stay.
- Archived cases can't be edited until they are restored.
- The dashboard leaves out archived projects. It also no longer loads every case you were ever assigned.
- Developers now see unassigned open defects on their projects. Before, a defect sent to "all developers" never appeared in their list.

**Other**
- Commenting on an unassigned defect wrote a notification for user id −1. That no longer happens.
- Defect lists on the run and case pages no longer look up each assignee with a separate database query.

## Frontend fixes

- When the server is waking up, a page reload no longer logs you out. You get a Retry screen instead.
- After a save, the page no longer shows data from a request that started before the save.
- After logout, a late response can't fill the next user's screen with your data.
- A late "not logged in" response from an old token no longer logs you out of the new session.
- Defects page:
  - The "What failed in the run" section shows the real result.
  - "Reported by me" and "Assigned to me" no longer include closed defects.
  - The "Needs me" tab has its own empty message.
  - After "Mark fixed", the retest run updates.
- Cases page:
  - Bulk selection drops cases that are no longer in the list.
  - Bulk delete only reports "used in runs" for cases that really are.
  - "New case" doesn't open the editor when the project has no modules.
- Developers no longer appear in the team and assign pickers.
- You can't click your own role toggle, which the server would reject anyway.
- Pressing Esc in the search palette no longer also closes the drawer behind it.
- The dashboard's "waiting" count is no longer capped at 100.

## Clutter removed

- **Dashboard:** the stats row that repeated the cards. Developers also no longer load the tester dashboard.
- **Project page:** the header stats that repeated the tab counts, the "You: role" badge, the developer banner, and the duplicate "Test case" / "New test run" buttons (each tab has its own).
- **Defect page:**
  - Removed the "How this works" card, the status stepper, and the "Reported by" and "Retest" side blocks, which repeated the header.
  - "Mark fixed" is now the main button.
  - When you log a defect, the description starts empty instead of copying the steps.
- **Sidebar:** the second search button. The top-bar "Jump to…" and Ctrl K remain.
- **Run builder:** warnings moved to the top, and the subtitle and other explanatory text removed.
- **Projects and People pages:** subtitles and explainer text removed.

## Not done yet (recommended next)

1. **Locking a user out.** There is no deactivate. Changing a password doesn't sign that person out of sessions they already have open, for up to 12 hours. This needs an `active` flag and a token version on the user.
2. **Changing an account between Developer and another role** rewrites every project role. For example, a manager who becomes a developer and then changes back loses their manager roles. Their open cases also stay assigned to them.
3. **Naming.** The **Retest** result (on a case) and **Retest** runs (for fixed defects) share a name, which is easy to confuse. Consider renaming the result to "Re-run".
4. **No automated tests.** The checks for this work were API scripts and a manual click-through. A small integration test for the defect and retest loop would stop it breaking again.

## How this was verified

- An API script against the local backend (Docker) ran the full loop: log a defect, fix it, fail the retest (the run completes and the defect reopens), fix it again (the same run reopens), pass the retest (the run completes and the defect closes). It also covered closing a defect by hand while it waited for retest.
- A second script checked the permission and cleanup fixes: developers on teams, team changes by someone other than the creator, archiving a case, a developer seeing an unassigned defect, and removing a member.
- In the browser: executed a two-case run with the keyboard (P, then Enter, twice). After the last case the drawer closed, the "Close run" prompt appeared, and the run completed. The dashboard, Defects and defect detail pages showed no console errors.
