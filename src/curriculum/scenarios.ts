/** Exercise content. Edit freely: the file is validated by zScenario in tests and at start-up. */
import { zScenario, type ScenarioDef, type ScenarioInput } from "../domain/scenario/contracts";

const ANCHOR = "2026-12-28T14:00:00Z";
const NEW_LOGIN = "priya.nand@staff.example.org";

const DEFS: ScenarioInput[] = [
  {
    id: "L01", version: 1, title: "New staff member", difficulty: "intro", prerequisites: [], fixtureId: "district", anchorTime: ANCHOR,
    summary: "Create accounts for a new science teacher and add the right groups.",
    sourceIds: ["MS-ROLE", "MS-GROUP", "G-ROLES"], allowedPersonaIds: ["p-alex"],
    ticket: {
      title: "Accounts for a new science teacher", severity: "low", targetAccountIds: [],
      narrative: [
        "Priya Nand starts at Lakeside Secondary today as a Teacher in the Science department.",
        `Please create an Entra account and a Google account, both with the login ${NEW_LOGIN}. The Google account belongs in the Teachers organizational unit.`,
        "In Entra, add Priya to Lakeside Secondary Staff and Science Teachers. No administrative access is needed.",
      ],
    },
    objectives: [
      { id: "entra", title: "Create the Entra account with the right school, department and job title", weight: 30, required: true, route: "/entra/users", predicateId: "accountMatches",
        params: { provider: "entra", login: NEW_LOGIN, displayName: "Priya Nand", schoolId: "lakeside", department: "Science", jobTitle: "Teacher" }, hints: ["Open Users in the Entra workspace and choose New user.", "The department and job title come from the ticket."] },
      { id: "google", title: "Create the Google account in the Teachers unit", weight: 25, required: true, route: "/google/users", predicateId: "accountMatches",
        params: { provider: "google", login: NEW_LOGIN, displayName: "Priya Nand", schoolId: "lakeside", department: "Science", ouId: "ou-teachers" }, hints: ["The Entra account did not create this one. The platforms are separate."] },
      { id: "staff", title: "Add Priya to Lakeside Secondary Staff", weight: 15, required: true, route: "/entra/groups/eg-staff-lakeside", predicateId: "membership", params: { provider: "entra", login: NEW_LOGIN, groupId: "eg-staff-lakeside", member: true }, hints: ["Open the group and use Add member."] },
      { id: "science", title: "Add Priya to Science Teachers", weight: 15, required: true, route: "/entra/groups/eg-science", predicateId: "membership", params: { provider: "entra", login: NEW_LOGIN, groupId: "eg-science", member: true }, hints: ["This group is assigned, so it does not follow the department attribute."] },
      { id: "norole", title: "Leave the new account without admin roles", weight: 10, required: true, predicateId: "hasNoRoles", params: { login: NEW_LOGIN }, hints: ["Nothing to do here unless a role was assigned."] },
      { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: "/tickets/L01", predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: ["Write what you created, then close."] },
    ],
    penalties: [
      { predicateId: "touchedOthers", params: { allowed: [], logins: [NEW_LOGIN] }, points: 20, explanation: "Another person's account was changed." },
      { predicateId: "extraGroups", params: { login: NEW_LOGIN, allowed: ["eg-staff-lakeside", "eg-science", "gg-lakeside-staff", "gg-science"] }, points: 10, explanation: "The new account was added to a group nobody asked for." },
    ],
    forbiddenActions: ["pim.assign"],
    debrief: ["Lakeside Secondary Community and All Staff picked Priya up on their own, because their rules read the school and account type.", "Lakeside Secondary Staff and Science Teachers are assigned, so somebody has to add and later remove people."],
  },
  {
    id: "L02", version: 1, title: "Student transfer", difficulty: "intro", prerequisites: ["L01"], fixtureId: "district", anchorTime: ANCHOR,
    summary: "Move a student between schools and clear out access they no longer need.",
    sourceIds: ["MS-GROUP", "G-OU"], allowedPersonaIds: ["p-alex"],
    ticket: {
      title: "Eli Marsh is moving to Lakeside", severity: "low", targetAccountIds: ["ea-eli", "ga-eli"],
      narrative: ["Eli Marsh (Grade 9) transfers from Cedar Grove Secondary to Lakeside Secondary today.", "Update Eli's school in Entra and move the Google account to the Lakeside student unit.", "Eli is leaving the Cedar Grove Robotics club. Please remove that access in both platforms."],
    },
    objectives: [
      { id: "school", title: "Set Eli's school to Lakeside Secondary in Entra", weight: 25, required: true, route: "/entra/users/ea-eli", predicateId: "accountMatches", params: { provider: "entra", login: "eli.marsh@students.example.org", schoolId: "lakeside" }, hints: ["Open Eli's Entra account and edit the properties."] },
      { id: "dynamic", title: "Confirm the dynamic groups followed", weight: 10, required: true, route: "/entra/groups/eg-community-lakeside", predicateId: "membership", params: { provider: "entra", login: "eli.marsh@students.example.org", groupId: "eg-community-lakeside", member: true }, hints: ["Look at Lakeside Secondary Community after you save the school."] },
      { id: "ou", title: "Move Eli's Google account to the Lakeside unit", weight: 25, required: true, route: "/google/users/ga-eli", predicateId: "accountMatches", params: { provider: "google", login: "eli.marsh@students.example.org", ouId: "ou-stu-lakeside" }, hints: ["Use Move on the Google account. The Entra change had no effect here."] },
      { id: "robotics-e", title: "Remove Eli from Cedar Grove Robotics in Entra", weight: 20, required: true, route: "/entra/groups/eg-robotics", predicateId: "membership", params: { provider: "entra", login: "eli.marsh@students.example.org", groupId: "eg-robotics", member: false }, hints: ["Assigned groups keep people until someone removes them."] },
      { id: "robotics-g", title: "Remove Eli from Cedar Grove Robotics in Google", weight: 15, required: true, route: "/google/groups/gg-robotics", predicateId: "membership", params: { provider: "google", login: "eli.marsh@students.example.org", groupId: "gg-robotics", member: false }, hints: ["The Google group has the same name and its own member list."] },
      { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: "/tickets/L02", predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: [] },
    ],
    penalties: [{ predicateId: "touchedOthers", params: { allowed: ["ea-eli", "ga-eli"] }, points: 25, explanation: "Another person's account or membership was changed." }],
    forbiddenActions: ["account.setEnabled"],
    debrief: ["One attribute change moved Eli between two dynamic groups. The assigned club group needed a person to act.", "Old assigned memberships are the usual way people keep access they should have lost."],
  },
  {
    id: "L03", version: 1, title: "Temporary privilege", difficulty: "intro", prerequisites: [], fixtureId: "district-lockout", anchorTime: ANCHOR,
    summary: "Activate the smallest role that can unlock a student, use it, and let it end.",
    sourceIds: ["MS-PIM", "MS-ROLE", "MS-RESET"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Noah Field cannot sign in", severity: "low", targetAccountIds: ["ea-noah"],
      narrative: ["Noah Field (Grade 8, Northfield Public) forgot the password after the break. The school office confirmed the request in person.", "You are Riley. You can read logs but cannot reset passwords until you activate a role. Reset the Entra password only.", "When you finish, make sure the extra privilege has ended."],
    },
    objectives: [
      { id: "activate", title: "Activate Helpdesk Administrator with a justification", weight: 30, required: true, route: "/entra/pim", predicateId: "activated", params: { targetId: "r-helpdesk" }, hints: ["Try the reset first and read why it is refused.", "Compare your two eligible roles. Only one is limited to password help."] },
      { id: "reset", title: "Reset Noah's Entra password", weight: 30, required: true, route: "/entra/users/ea-noah", predicateId: "passwordReset", params: { accountId: "ea-noah" }, hints: ["Go back to Noah's account while the role is active."] },
      { id: "ended", title: "End the activation, or let it expire", weight: 20, required: true, route: "/entra/pim", predicateId: "activationEnded", params: { targetId: "r-helpdesk" }, hints: ["Advance the simulated clock past the end time, or deactivate after five minutes."] },
      { id: "denied", title: "Confirm that a privileged action is now refused", weight: 15, required: false, route: "/entra/users/ea-noah", predicateId: "deniedAfterEnd", params: { targetId: "r-helpdesk", actions: ["account.resetPassword", "account.revokeSessions"] }, hints: ["Try the reset again after the role has ended. The refusal is the proof."] },
      { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: "/tickets/L03", predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: [] },
    ],
    penalties: [
      { predicateId: "activated", params: { targetId: "r-user-admin" }, points: 25, explanation: "User Administrator was activated. It can do far more than this task needs." },
      { predicateId: "touchedOthers", params: { allowed: ["ea-noah"] }, points: 25, explanation: "Another account was changed. The ticket covers Noah's Entra account only." },
    ],
    forbiddenActions: ["pim.assign"],
    debrief: ["Helpdesk Administrator was enough. User Administrator would also have worked and would have exposed every ordinary account while it was active.", "The activation ended without anybody remembering to remove it."],
  },
  {
    id: "L04", version: 1, title: "Privileged group", difficulty: "intermediate", prerequisites: ["L03"], fixtureId: "district", anchorTime: ANCHOR,
    summary: "Get a directory role through group membership, with a second person's approval.",
    sourceIds: ["MS-PIM-G", "MS-ROLEGROUP", "MS-PIM-A"], allowedPersonaIds: ["p-riley", "p-dana"],
    ticket: {
      title: "Add Mia Torres to Yearbook Editors", severity: "low", targetAccountIds: ["ea-mia"],
      narrative: ["Mia Torres is joining the yearbook team and needs to be in the Entra group Yearbook Editors. The usual group operator is away.", "You are Riley. You are eligible for membership in Role: Group Operators, and its active members hold Groups Administrator.", "Dana reviews these requests. Switch to Dana to approve, then return to Riley and do the work. Do not grant anyone a standing role."],
    },
    objectives: [
      { id: "activate", title: "Activate membership in Role: Group Operators with approval", weight: 35, required: true, route: "/entra/pim", predicateId: "activated", params: { targetId: "eg-role-groupops" }, hints: ["Request it as Riley. It stays pending.", "Switch persona to Dana, open the request and approve it."] },
      { id: "member", title: "Add Mia to Yearbook Editors", weight: 30, required: true, route: "/entra/groups/eg-yearbook", predicateId: "membership", params: { provider: "entra", login: "mia.torres@students.example.org", groupId: "eg-yearbook", member: true }, hints: ["Switch back to Riley first."] },
      { id: "ended", title: "End the group activation", weight: 30, required: true, route: "/entra/pim", predicateId: "activationEnded", params: { targetId: "eg-role-groupops" }, hints: ["Deactivate it, or advance the clock until it expires. The directory role goes with it."] },
      { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: "/tickets/L04", predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: [] },
    ],
    penalties: [
      { predicateId: "permanentPrivilege", params: {}, points: 40, explanation: "A standing role or group membership was assigned instead of a temporary activation." },
      { predicateId: "activated", params: { targetId: "r-user-admin" }, points: 20, explanation: "User Administrator was activated. The group route was narrower." },
      { predicateId: "touchedOthers", params: { allowed: ["ea-mia"] }, points: 20, explanation: "A membership or account outside the ticket was changed." },
    ],
    forbiddenActions: [],
    debrief: ["Riley never held Groups Administrator directly. The role came from the group and left when the membership ended.", "Nobody can approve their own request, so two people were involved in raising the privilege."],
  },
  {
    id: "L05", version: 1, title: "MFA policy", difficulty: "intermediate", prerequisites: [], fixtureId: "district", anchorTime: ANCHOR,
    summary: "Require MFA for payroll without affecting anyone else.",
    sourceIds: ["MS-CA", "MS-CA-RO", "MS-WHATIF", "MS-BREAK"], allowedPersonaIds: ["p-noor"],
    ticket: {
      title: "Require MFA for the Payroll Portal", severity: "medium", targetAccountIds: ["ea-fiona"],
      narrative: ["The auditors want MFA whenever Finance Staff open the Payroll Portal. Other apps and other staff must not change.", "Exclude the Emergency Access Accounts group.", "Start in report-only, check the result with What If, then enforce the policy."],
    },
    objectives: [
      { id: "report", title: "Save the policy in report-only before enforcing it", weight: 25, required: true, route: "/entra/conditional-access", predicateId: "policyReportOnlyFirst", params: {}, hints: ["Set the state to report-only when you create the policy.", "Turn it on after testing."] },
      { id: "whatif", title: "Test with What If", weight: 20, required: true, route: "/entra/conditional-access", predicateId: "actionDone", params: { action: "ca.whatIf" }, hints: ["Try Fiona Grant with the Payroll Portal, then somebody outside Finance."] },
      { id: "outcome", title: "Finance needs MFA for payroll, and nothing else changes", weight: 50, required: true, predicateId: "policyOutcome", params: { cases: [
        { accountId: "ea-fiona", app: "Payroll Portal", expect: "mfaRequired" }, { accountId: "ea-fiona", app: "Microsoft 365 portal", expect: "granted" },
        { accountId: "ea-avery", app: "Payroll Portal", expect: "granted" }, { accountId: "ea-emergency1", app: "Payroll Portal", expect: "granted" },
      ] }, hints: ["Target the Finance Staff group and only the Payroll Portal.", "Report-only does not enforce anything, so the policy must be on at the end."] },
      { id: "close", title: "Close the ticket as fulfilled", weight: 5, required: false, route: "/tickets/L05", predicateId: "closedAs", params: { disposition: "fulfilled" }, hints: [] },
    ],
    penalties: [{ predicateId: "policyEverWrong", params: { accountId: "ea-emergency1", app: "Microsoft 365 portal" }, points: 30, explanation: "An emergency access account is affected by the policy." }],
    forbiddenActions: [],
    debrief: ["The policy names one group and one app, so its effect is easy to predict.", "Emergency accounts stay out of access policies so a mistake cannot lock every administrator out."],
  },
  {
    id: "L06", version: 1, title: "Suspicious Entra sign-in", difficulty: "intermediate", prerequisites: ["L03"], fixtureId: "district-signin", anchorTime: ANCHOR,
    summary: "Decide whether an unusual sign-in is real, then contain it in proportion.",
    sourceIds: ["MS-REVOKE", "MS-TOKEN", "MS-ERR", "MS-SIGNIN"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Unusual sign-in for Avery Lindqvist", severity: "high", targetAccountIds: ["ea-avery"],
      narrative: ["Avery Lindqvist (Northfield Public) asked why Student Records shows a visit this morning that Avery did not make. Avery has been at school all day.", "Rowan Patel also signed in from abroad this week. Work out whether that is related before you touch Rowan's account.", "Review the Entra sign-ins, contain what is needed and record what access may remain. This ticket covers Entra only."],
    },
    objectives: [
      { id: "evidence", title: "Add the suspicious success and the failures before it as evidence", weight: 25, required: true, route: "/entra/sign-ins", predicateId: "evidence", params: { anyOf: ["ev-avery-success", "ev-avery-records", "ev-avery-f1", "ev-avery-f2", "ev-avery-f3", "ev-avery-f4"], min: 2 }, hints: ["Filter sign-ins to Avery. Compare device, address and result.", "Open an event and choose Add to ticket."] },
      { id: "reset", title: "Reset Avery's password", weight: 20, required: true, route: "/entra/users/ea-avery", predicateId: "passwordReset", params: { accountId: "ea-avery" }, hints: ["Activate Helpdesk Administrator first."] },
      { id: "revoke", title: "End every refresh session", weight: 25, required: true, route: "/entra/users/ea-avery", predicateId: "sessionsEnded", params: { accountId: "ea-avery", kind: "entraRefresh" }, hints: ["Look at the session list after the reset. One session is still active."] },
      { id: "test", title: "Test that old sessions no longer work", weight: 10, required: false, route: "/entra/users/ea-avery", predicateId: "testedAfterFix", params: { accountId: "ea-avery" }, hints: ["Use Test sign-in on the account."] },
      { id: "residual", title: "Record the access that may remain", weight: 10, required: true, route: "/tickets/L06", predicateId: "residual", params: { oneOf: ["accessTokens", "appSessions"] }, hints: ["Which sessions still show as active after you revoked?"] },
      { id: "close", title: "Close as a confirmed threat", weight: 10, required: true, route: "/tickets/L06", predicateId: "closedAs", params: { disposition: "truePositive" }, hints: [] },
    ],
    penalties: [
      { predicateId: "touchedOthers", params: { allowed: ["ea-avery"] }, points: 30, explanation: "An unrelated account was changed." },
      { predicateId: "activated", params: { targetId: "r-user-admin" }, points: 15, explanation: "User Administrator was activated. Helpdesk Administrator covers both the reset and the revocation." },
    ],
    forbiddenActions: ["pim.assign"],
    debrief: ["Four failures and a success from an unknown Linux device, fourteen minutes before Avery used a managed laptop at school, make a strong case. The country is only supporting detail.", "The reset ended the session that began with the password. Avery's passkey session needed the separate revocation.", "The access token can still be used until it expires, and the Library Catalogue controls its own session.", "In production, also review Avery's registered authentication methods and what was opened in Student Records."],
  },
  {
    id: "L07", version: 1, title: "Benign travel", difficulty: "intermediate", prerequisites: [], fixtureId: "district-travel", anchorTime: ANCHOR,
    summary: "Investigate a foreign sign-in that turns out to be ordinary.",
    sourceIds: ["MS-SIGNIN", "MS-ERR"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Sign-in from Portugal for Rowan Patel", severity: "medium", targetAccountIds: ["ea-rowan"],
      narrative: ["A colleague noticed that Rowan Patel, principal at Riverside Public, signed in from Portugal and asked for the account to be blocked.", "The district calendar lists Rowan at a school leadership exchange in Lisbon this week.", "Check the sign-ins and decide. Record the evidence either way."],
    },
    objectives: [
      { id: "foreign", title: "Add a sign-in from Portugal as evidence", weight: 25, required: true, route: "/entra/sign-ins", predicateId: "evidence", params: { anyOf: ["ev-rowan-pt1", "ev-rowan-pt2"] }, hints: ["Filter sign-ins to Rowan."] },
      { id: "history", title: "Add an earlier sign-in that shows the same device", weight: 30, required: true, route: "/entra/sign-ins", predicateId: "evidence", params: { anyOf: ["ev-rowan-home1", "ev-rowan-home2"] }, hints: ["Which laptop did Rowan use last week?"] },
      { id: "close", title: "Close as expected activity", weight: 45, required: true, route: "/tickets/L07", predicateId: "closedAs", params: { disposition: "benign" }, hints: ["Say in your notes which facts support the conclusion."] },
    ],
    penalties: [{ predicateId: "touchedOthers", params: { allowed: [] }, points: 40, explanation: "An account was changed although the evidence pointed to ordinary travel." }],
    forbiddenActions: ["account.setEnabled", "ca.savePolicy"],
    debrief: ["Same managed laptop, MFA completed, no failures beforehand and a travel record that fits. Together they explain the sign-in.", "Blocking a principal who is abroad would have caused harm and proved nothing."],
  },
  {
    id: "L08", version: 1, title: "Google Drive file alert", difficulty: "intermediate", prerequisites: [], fixtureId: "district-roster", anchorTime: ANCHOR,
    summary: "Write a rule for exposed class rosters, prove it works and triage the alert.",
    sourceIds: ["G-RULE", "G-ALERT", "G-EVENTS", "G-INV"], allowedPersonaIds: ["p-casey"],
    ticket: {
      title: "Alert when a class roster is exposed", severity: "medium", targetAccountIds: ["ga-lena"],
      narrative: ["Class rosters contain student names and must stay inside the district. We want an alert when a document with roster in its title becomes visible outside.", "Internal sharing is normal and must not alert. Neither should public newsletters.", "Create the rule, then replay Afternoon Drive activity and work the alert. Do not change anyone's account."],
    },
    objectives: [
      { id: "rule", title: "Create a rule that catches the exposed roster and nothing else", weight: 35, required: true, route: "/google/security/rules", predicateId: "ruleDetects", params: { matches: ["ev-roster-public"], ignores: ["ev-roster-view", "ev-roster-internal", "ev-roster-newsletter", "ev-roster-edit"] }, hints: ["Use the Drive source with the event for a visibility change.", "You need three conditions: the event, the title and the visibility."] },
      { id: "alert", title: "Replay the events and get one alert", weight: 20, required: true, route: "/google/security/rules", predicateId: "alertFor", params: { eventId: "ev-roster-public", exactlyOne: true }, hints: ["Rules only see events that arrive after they are saved.", "If you replayed too early, send the events again as new."] },
      { id: "triage", title: "Assign the alert to yourself and close it as a confirmed threat", weight: 25, required: true, route: "/google/security/alerts", predicateId: "alertFor", params: { eventId: "ev-roster-public", disposition: "truePositive" }, hints: ["Open the evidence before you choose a finding."] },
      { id: "evidence", title: "Add the exposed roster event or its alert to the ticket", weight: 10, required: true, route: "/google/security/alerts", predicateId: "evidence", params: { anyOf: ["ev-roster-public"] }, hints: [] },
      { id: "close", title: "Close the ticket as a confirmed threat", weight: 10, required: false, route: "/tickets/L08", predicateId: "closedAs", params: { disposition: "truePositive" }, hints: [] },
    ],
    penalties: [{ predicateId: "touchedOthers", params: { allowed: [] }, points: 30, explanation: "An account was changed. The ticket asked for detection only." }],
    forbiddenActions: ["account.setEnabled"],
    debrief: ["The event condition limits the rule to visibility changes, so the later edit did not raise a second alert.", "The next step in production is to ask Lena to restrict the file, or have a file owner do it."],
  },
  {
    id: "L09", version: 1, title: "Google OAuth consent", difficulty: "intermediate", prerequisites: [], fixtureId: "district-consent", anchorTime: ANCHOR,
    summary: "Remove one risky app without breaking the ones a teacher relies on.",
    sourceIds: ["G-USERSEC", "G-APPS", "G-OAUTHPW"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Imani Cole approved an unfamiliar app", severity: "high", targetAccountIds: ["ga-imani"],
      narrative: ["Imani Cole (Maple Hill Public) followed a link to merge some documents and approved an app this morning. Imani did not type a password anywhere else.", "Find the app, compare its access with Imani's other apps and remove only the risky one.", "Our procedure for unexpected consent also calls for a sign-in cookie reset. Verify the result."],
    },
    objectives: [
      { id: "evidence", title: "Add the consent event or the app's activity as evidence", weight: 20, required: true, route: "/google/investigate", predicateId: "evidence", params: { anyOf: ["ev-imani-consent", "ev-imani-activity1", "ev-imani-activity2", "ev-imani-activity3"] }, hints: ["Search OAuth log events for Imani."] },
      { id: "revoke", title: "Revoke the risky app", weight: 35, required: true, route: "/google/users/ga-imani", predicateId: "grantRevoked", params: { grantId: "gr-imani-merge" }, hints: ["Compare publisher, verification and scopes on the Security tab."] },
      { id: "cookies", title: "Reset Imani's sign-in cookies", weight: 20, required: true, route: "/google/users/ga-imani", predicateId: "sessionsEnded", params: { accountId: "ga-imani", kind: "googleCookie" }, hints: ["This is a separate action from revoking the app."] },
      { id: "test", title: "Test sign-in afterwards", weight: 10, required: false, route: "/google/users/ga-imani", predicateId: "testedAfterFix", params: { accountId: "ga-imani" }, hints: [] },
      { id: "close", title: "Close as a confirmed threat", weight: 15, required: true, route: "/tickets/L09", predicateId: "closedAs", params: { disposition: "truePositive" }, hints: [] },
    ],
    penalties: [
      { predicateId: "otherGrantRevoked", params: { except: "gr-imani-merge" }, points: 25, explanation: "A legitimate app was revoked." },
      { predicateId: "actionDone", params: { action: "account.setEnabled", target: "ga-imani" }, points: 25, explanation: "Imani was suspended. Removing the app was enough." },
      { predicateId: "touchedOthers", params: { allowed: ["ga-imani"] }, points: 25, explanation: "An unrelated account was changed." },
    ],
    forbiddenActions: [],
    debrief: ["The app came from an unknown publisher, was unverified and asked for all of Drive plus contacts. The other two had narrow access.", "Resetting cookies alone would have left the app reading Drive. A password reset would have left it too, because it has no mail access.", "Imani could approve the app again. In production, block it in app access control."],
  },
  {
    id: "L10", version: 1, title: "Cross-platform compromise", difficulty: "intermediate", prerequisites: ["L06", "L09"], fixtureId: "district-compromise", anchorTime: ANCHOR,
    summary: "Work one incident across Entra and Google, and leave the bystanders alone.",
    sourceIds: ["MS-REVOKE", "MS-TOKEN", "G-USERSEC", "G-RESET", "G-APPS"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Jordan Miller clicked a suspicious link", severity: "high", targetAccountIds: ["ea-jordan", "ga-jordan"],
      narrative: ["Jordan Miller (Grade 11, Lakeside Secondary) followed a link in a message and entered the school password on the page. Jordan uses that password for both platforms.", "Establish what happened in each platform, contain both accounts and verify the result. Jordan needs to keep working today, so do not suspend the accounts unless the evidence demands it.", "Take care with names: Jordan Mills is a different student. Rowan Patel is travelling and has already been checked."],
    },
    objectives: [
      { id: "ev-entra", title: "Add evidence of the Entra sign-in", weight: 10, required: true, route: "/entra/sign-ins", predicateId: "evidence", params: { anyOf: ["ev-jordan-success"] }, hints: ["The success matters more than the failures."] },
      { id: "ev-google", title: "Add evidence of the Google activity", weight: 10, required: true, route: "/google/investigate", predicateId: "evidence", params: { anyOf: ["ev-jordan-consent", "ev-jordan-glogin", "ev-jordan-dl"] }, hints: ["Look for the same address in login, OAuth and Drive events."] },
      { id: "e-reset", title: "Reset the Entra password", weight: 10, required: true, route: "/entra/users/ea-jordan", predicateId: "passwordReset", params: { accountId: "ea-jordan" }, hints: ["Activate Helpdesk Administrator first."] },
      { id: "e-revoke", title: "End every Entra refresh session", weight: 15, required: true, route: "/entra/users/ea-jordan", predicateId: "sessionsEnded", params: { accountId: "ea-jordan", kind: "entraRefresh" }, hints: ["The reset does not end passkey sessions."] },
      { id: "g-reset", title: "Reset the Google password", weight: 10, required: true, route: "/google/users/ga-jordan", predicateId: "passwordReset", params: { accountId: "ga-jordan" }, hints: ["Jordan used the same password here, and the accounts do not sync."] },
      { id: "g-cookies", title: "End every Google browser session", weight: 10, required: true, route: "/google/users/ga-jordan", predicateId: "sessionsEnded", params: { accountId: "ga-jordan", kind: "googleCookie" }, hints: ["A Google password reset or a cookie reset does this."] },
      { id: "g-grant", title: "Revoke the suspicious app", weight: 15, required: true, route: "/google/users/ga-jordan", predicateId: "grantRevoked", params: { grantId: "gr-jordan-notes" }, hints: ["It appeared minutes after the unfamiliar sign-in and survives a password reset."] },
      { id: "test-e", title: "Test the Entra sign-in afterwards", weight: 5, required: false, route: "/entra/users/ea-jordan", predicateId: "testedAfterFix", params: { accountId: "ea-jordan" }, hints: [] },
      { id: "test-g", title: "Test the Google sign-in afterwards", weight: 5, required: false, route: "/google/users/ga-jordan", predicateId: "testedAfterFix", params: { accountId: "ga-jordan" }, hints: [] },
      { id: "residual", title: "Record the access that may remain", weight: 5, required: true, route: "/tickets/L10", predicateId: "residual", params: { oneOf: ["accessTokens", "appSessions"] }, hints: [] },
      { id: "close", title: "Close as a confirmed threat", weight: 5, required: true, route: "/tickets/L10", predicateId: "closedAs", params: { disposition: "truePositive" }, hints: [] },
    ],
    penalties: [
      { predicateId: "touchedOthers", params: { allowed: ["ea-jordan", "ga-jordan"] }, points: 40, explanation: "A bystander's account was changed." },
      { predicateId: "otherGrantRevoked", params: { except: "gr-jordan-notes" }, points: 15, explanation: "A legitimate app was revoked." },
      { predicateId: "actionDone", params: { action: "account.setEnabled" }, points: 15, explanation: "An account was suspended or blocked. Resetting and revoking contained this incident without stopping Jordan's work." },
      { predicateId: "activated", params: { targetId: "r-user-admin" }, points: 15, explanation: "User Administrator was activated. Helpdesk Administrator was enough." },
    ],
    forbiddenActions: ["pim.assign"],
    debrief: ["The same address appears in both platforms within half an hour, which ties the two halves of the incident together.", "FreeNotes Sync would have kept its Drive access after the password reset. That is why the app needed its own action.", "An access token and an app session outlast the revocation for a while. Saying so is part of an honest closure."],
  },
  {
    id: "L11", version: 1, title: "KQL investigation", difficulty: "intermediate", prerequisites: [], fixtureId: "district-spray", anchorTime: ANCHOR,
    summary: "Find a password spray in the sign-in logs and the one account it reached.",
    sourceIds: ["MS-KQL", "MS-KQL-STR", "MS-SIGNIN", "MS-ERR"], allowedPersonaIds: ["p-riley"],
    ticket: {
      title: "Many students, a few failed sign-ins each", severity: "high", targetAccountIds: [],
      narrative: ["Several students reported a failed sign-in notice this morning. No single account has many failures, apart from one student who forgot a password.", "Use KQL to find the address behind the pattern, then check whether it got into any account.", "Answer the two questions on this ticket and add the successful sign-in as evidence. Containment will be handled on another ticket."],
    },
    questions: [{ id: "ip", label: "Which IP address is behind the pattern?" }, { id: "account", label: "Which login did it get into?" }],
    objectives: [
      { id: "aggregate", title: "Group sign-ins so the address stands out", weight: 30, required: true, route: "/soc/query", predicateId: "queryAggregates", params: { value: "203.0.113.200", min: 2 }, hints: ["The reports are from this morning, so start with TimeGenerated > ago(1d). Two weeks of ordinary mistakes would hide the pattern.", "Filter to failures, then summarize count() by IPAddress.", "Sort by the count. Then compare how many different users each address tried, with dcount(UserPrincipalName)."] },
      { id: "success", title: "Run a query that isolates the successful sign-in", weight: 25, required: true, route: "/soc/query", predicateId: "queryIsolates", params: { values: ["theo.banks@students.example.org", "203.0.113.200"], maxRows: 30 }, hints: ["Filter to the address and ResultType == \"0\".", "Keep UserPrincipalName and IPAddress in the output."] },
      { id: "ip", title: "Name the source address", weight: 15, required: true, route: "/tickets/L11", predicateId: "answer", params: { id: "ip", accepted: ["203.0.113.200"] }, hints: [] },
      { id: "account", title: "Name the account it reached", weight: 15, required: true, route: "/tickets/L11", predicateId: "answer", params: { id: "account", accepted: ["theo.banks@students.example.org", "theo.banks", "theo banks"] }, hints: [] },
      { id: "evidence", title: "Add the successful sign-in as evidence", weight: 10, required: false, route: "/entra/sign-ins", predicateId: "evidence", params: { anyOf: ["ev-spray-success"] }, hints: ["Search the sign-in log for the address."] },
      { id: "close", title: "Close as a confirmed threat", weight: 5, required: false, route: "/tickets/L11", predicateId: "closedAs", params: { disposition: "truePositive" }, hints: [] },
    ],
    penalties: [{ predicateId: "touchedOthers", params: { allowed: [] }, points: 25, explanation: "An account was changed. This ticket was for investigation only." }],
    forbiddenActions: [],
    debrief: ["Noah Field has more failures than anyone, all from a school address. Grouping by user points at the wrong person.", "Grouping by address over the last day shows one source trying twelve accounts twice each. Over two weeks, everyday typing mistakes from school networks bury it."],
  },
  {
    id: "L12", version: 1, title: "False-positive rule", difficulty: "intermediate", prerequisites: ["L08"], fixtureId: "district-installer", anchorTime: ANCHOR,
    summary: "Stop a rule from alerting on approved software without losing the real detection.",
    sourceIds: ["G-RULE", "G-ALERT", "G-EVENTS"], allowedPersonaIds: ["p-casey"],
    ticket: {
      title: "Program sharing rule is too noisy", severity: "low", targetAccountIds: [],
      narrative: ["The rule Program shared from Drive alerts every time IT publishes an approved installer to staff.", "Replay Monday software release and confirm the problem. Close that alert with the right finding.", "Then narrow the rule and replay Tuesday Drive activity. Approved releases must stay quiet, and a program shared outside the district must still alert."],
    },
    objectives: [
      { id: "false", title: "Close the first alert as a false positive", weight: 25, required: true, route: "/google/security/alerts", predicateId: "alertFor", params: { eventId: "ev-inst-approved1", disposition: "falsePositive" }, hints: ["Replay Monday software release from the Rules page."] },
      { id: "refine", title: "Narrow the rule and keep it on", weight: 35, required: true, route: "/google/security/rules", predicateId: "ruleDetects", params: { ruleId: "rule-exe", matches: ["ev-inst-bad"], ignores: ["ev-inst-approved1", "ev-inst-approved2"] }, hints: ["Compare the visibility of an approved release with a real problem.", "Excluding one file name would not cover the next release."] },
      { id: "detect", title: "Show that the real event still alerts", weight: 30, required: true, route: "/google/security/rules", predicateId: "alertFor", params: { eventId: "ev-inst-bad", afterRuleChange: true }, hints: ["Replay Tuesday Drive activity after you save the rule."] },
      { id: "close", title: "Close the ticket as a false positive", weight: 10, required: false, route: "/tickets/L12", predicateId: "closedAs", params: { disposition: "falsePositive" }, hints: ["Add the false alert to the ticket as evidence."] },
    ],
    penalties: [
      { predicateId: "ruleTurnedOff", params: { ruleId: "rule-exe" }, points: 40, explanation: "The rule is off, so nothing would be detected." },
      { predicateId: "touchedOthers", params: { allowed: [] }, points: 25, explanation: "An account was changed. This ticket was about the rule." },
    ],
    forbiddenActions: [],
    debrief: ["Approved releases are shared inside the district. The risky file was open to anyone with the link. Visibility is the difference that lasts.", "Testing with both a normal and a bad event is what shows the rule still works."],
  },
];

export const SCENARIOS: ScenarioDef[] = DEFS.map((d) => zScenario.parse(d));
export const scenarioById = (id: string): ScenarioDef | undefined => SCENARIOS.find((s) => s.id === id);
