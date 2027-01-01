# Phase 1 plan: folders, schema, RLS

Status: approved. Phases 2 (schema, access rules, sign-in, profile), 3 (money logic), 4 (groups, invites, guests, shared expenses), 5 (balances, settling up, UPI), 6 (personal expenses, budgets, recurring expenses, insights), 7 (new design, live updates, notifications, installing, reading offline), 8 (friends across groups, quick add, repeating bills, statistics and the rest of [section 9](#9-added-in-phase-8)) and 9 (Android, deployment, checks on GitHub, see [section 10](#10-added-in-phase-9)) are built.

## 1. Folder structure

One package, no monorepo.

```
SuperSix/
├─ src/
│  ├─ domain/        Pure TypeScript, no Vue or Supabase imports. Tests sit beside each file
│  │                 money, split, balances, debts, friends, spending, outlook, dates, exchange,
│  │                 quickAdd, receiptText, splitwise, csv, upi, appLink, version
│  ├─ api/           The only place that talks to Supabase. One file per area,
│  │                 plus generated database types. Converts JSON numbers to bigint
│  ├─ platform/      What the device can do: share, UPI, vibration, icon number, reading a bill.
│  │                 The differences between a browser and the Android app are here
│  ├─ stores/        Pinia: session, ui
│  ├─ composables/   Shared Vue logic (loading a group, live updates, notifications, undo, shortcuts)
│  ├─ components/
│  ├─ pages/         One file per screen
│  ├─ connection.ts  deviceCache.ts   Offline state, and the copy of loaded data on the device
│  ├─ styles.css  theme.ts            The design: colours, cards, chips, spacing
│  ├─ router.ts  App.vue  main.ts
├─ worker/           Cloudflare Worker: a sign of life for the database, three times a day.
│                    The website itself is on Cloudflare Pages, for its short address
├─ supabase/
│  ├─ migrations/    Every schema change
│  ├─ tests/         pgTAP
│  └─ config.jsonc   Only for your computer
├─ e2e/              Playwright, runs against local Supabase
├─ android/          The Android app: its settings, icons and two small Java classes
├─ capacitor.config.ts
├─ .github/workflows/  checks, deploy, release, backup
├─ scripts/          Used by the workflows: backup, restore, checks of settings and of the APK
├─ docs/
├─ .env.example
└─ README.md
```

## 2. Versions

Checked against the npm registry on 2026-12-29.

| Package | Use | Why not the newest |
|---|---|---|
| Node | 24 LTS | Capacitor 9 CLI needs 24 or later |
| Vue / Vite | 3.5.48 / 8.4.6 | newest |
| TypeScript | 6.0.3 | 7.x breaks `vue-tsc`; `typescript-eslint` allows only below 6.1 |
| Vuetify | 3.13.8 | 4.4.2 exists; you asked for 3 |
| vee-validate / zod | 4.15.1 / 4.6.7 | newest. A small adapter in `src/formSchema.ts` replaces the official one, which needs an unsafe zod 3 |
| Capacitor | 9.2.1 | newest. Android 8 or later on phones |
| Android build | SDK 37, Gradle 9.8.2, Java 21 | What Capacitor 9 asks for |
| Wrangler | 4.177.0 | newest. Deploys to Cloudflare |
| supabase-js | 2.121.0 | newest |
| Chart.js | 4.6.4 | newest. Loaded only when Insights is opened |
| uqr | 0.1.3 | newest. Draws QR codes, no dependencies |
| vite-plugin-pwa | 2.0.0 | newest. Makes the web app installable |
| tesseract.js / @tesseract.js-data/eng | 7.0.0 / 1.0.0 | newest. Reads a photo of a bill on the device. Loaded only when used |
| query-persist-client-core / idb-keyval | 5.109.0 / 6.3.0 | Keep loaded data on the device. The first must match vue-query's version |

## 3. Tables

All ids are `uuid` unless noted. All tables have `created_at`; editable ones have `updated_at`.
Money is `bigint` paise, from 1 to 100,000,000,000 (₹100 crore) per record.
In TypeScript, money is also `bigint`.

| Table | Main columns |
|---|---|
| `profiles` | `id` → auth.users, `username` (unique, null for Google users), `display_name`, `avatar` (Google picture URL or a path in the avatars bucket), `default_currency`, `upi_id` |
| `groups` | `name`, `type`, `currency`, `simplify_debts`, `archived_at`, `budget`, `budget_until`, `usual_split jsonb` |
| `group_members` | `group_id`, `user_id` (null = guest), `display_name`, `role`, `left_at`, `last_read_activity_id` |
| `group_invites` | `group_id`, `code` (unique, 10 random characters), `claim_member_id` (guest to claim, or null), `created_by_member_id`, `expires_at` (7 days), `revoked_at` |
| `categories` | `owner_id` (null = default), `name`, `icon`, `color`, `archived_at` |
| `expenses` | `group_id` or `owner_id`, `created_by_member_id`, `description`, `amount`, `currency`, `spent_on`, `category_id`, `payment_method`, `split_method`, `receipt_path`, `recurring_id`, `group_recurring_id`, `recurring_on`, `original_currency`, `original_amount`, `exchange_rate`, `version`, `deleted_at` |
| `expense_payers` | `expense_id` + `member_id` (key), `group_id`, `amount` above 0 |
| `expense_splits` | `expense_id` + `member_id` (key), `group_id`, `amount` 0 or more, `input_value` (what was typed: percent × 100, or shares) |
| `expense_items` | `expense_id`, `group_id`, `name`, `amount`, `member_ids uuid[]`, `position` |
| `settlements` | `group_id`, `currency`, `from_member_id`, `to_member_id`, `amount`, `method`, `settled_on`, `note`, `created_by_member_id`, `deleted_at` |
| `budgets` | `user_id`, `category_id` (null = overall), `amount`, `currency` |
| `recurring_expenses` | `user_id`, `description`, `amount`, `currency`, `category_id`, `payment_method`, `frequency`, `start_on`, `next_on`, `end_on`, `active` |
| `group_recurring` | `group_id`, `frequency`, `start_on`, `next_on`, `created_by_member_id`. Only the rhythm: each new expense copies the latest one |
| `comments` | `expense_id`, `group_id`, `member_id`, `body`, `deleted_at` |
| `activity_log` | `id bigint`, `group_id`, `actor_member_id`, `action`, `entity_type`, `entity_id`, `summary jsonb` |

**Everything inside a group points to `group_members.id`, never to a user id.** This makes two features simple:

- Claiming a guest sets `user_id` on one row. All history stays attached.
- Deleting an account clears `user_id` and sets the name to "Deleted user" on that row. Balances do not change.

### Rules the database enforces

| Rule | How |
|---|---|
| An expense is either personal or in a group | Check: exactly one of `owner_id`, `group_id` is set |
| Payers and shares belong to the same group as the expense | Composite foreign keys that include `group_id` |
| One currency per group, locked once used | Foreign key (`group_id`, `currency`) → `groups` |
| Payments = shares = total | Checked in the RPC, and again by a trigger at commit |
| Recurring expenses never duplicate | Unique (`recurring_id`, `recurring_on`) and (`group_recurring_id`, `recurring_on`), including deleted rows |
| A converted amount follows from its rate | Check: `amount = round(original_amount * exchange_rate)` |
| One membership per user per group | Unique (`group_id`, `user_id`) |
| One owner per group | Partial unique index on `role = 'owner'` |
| Nobody pays themselves | Check: `from_member_id <> to_member_id` |
| Members who left always have a zero balance | Checked after every money change; the change is refused otherwise |

### Main indexes

- `expenses (group_id, spent_on desc, created_at desc)` and `(owner_id, spent_on desc, created_at desc)`, live rows only
- `expense_payers (group_id, member_id)`, `expense_splits (group_id, member_id)`
- `settlements (group_id, settled_on desc, created_at desc)`, `activity_log (group_id, id desc)`, `comments (expense_id, created_at)`
- `group_members (user_id)`, including people who left, because their share still counts in their own spending

## 4. Balances

- Net balance comes from a SQL function that applies your rule 4. The app loads expenses in pages, so it cannot total them itself. Tests run the same cases through SQL and TypeScript.
- **Simplify on:** TypeScript matches the largest debtor with the largest creditor.
- **Simplify off:** each expense is broken into "who owes whom". Debtors and creditors are lined up in member id order and matched by overlapping amounts. This is integer-only, so there is no rounding.
  Then two things are tidied up in TypeScript, without changing anyone's balance:
  - A circle (A owes B, B owes C, C owes A) is taken off. A payment made while simplifying was on can leave one behind.
  - A debt that ran through someone who has left goes directly between the others.
- Totals across groups are shown per currency and never added together.

### Spending

- What you spent = your personal expenses + your own share of group expenses. Payments between friends never count, because the expense already did.
- Home, budgets, Insights and the CSV file all use one SQL function for this, so they cannot disagree.
- A budget turns to a warning at exactly 80% and again at exactly 100%, in whole paise.
- Recurring dates are counted from the first date each time: 31 January is followed by 28 February and 31 March.

## 5. RLS and access

### Helpers

These live in a `private` schema that the API does not expose. They are `SECURITY DEFINER` with `search_path = ''`.

- `my_group_ids()`: groups where I am an active member
- `my_peer_ids()`: users who are active in those groups
- `my_member_id(group)`: my member row, or an error. Used inside RPCs

The policy on `group_members` calls `my_group_ids()`, which skips RLS. This avoids the recursion.

### Policies

Signed-out users can read no tables. They can call only `ping()`, for the keep-alive, and `login_email()`, for username sign-in.

| Table | Signed-in user can read | Can write directly |
|---|---|---|
| `profiles` | Self, and people in a shared group (covers UPI ID) | Own name, username, avatar, currency, UPI ID |
| `groups`, `group_members` | My groups | No |
| `group_invites` | Nothing | No |
| `categories` | Defaults and own | Own |
| `expenses` | Own personal, and my groups. Deleted rows hidden | No |
| `expense_payers`, `expense_splits`, `expense_items` | My groups | No |
| `settlements`, `comments` | My groups. Deleted rows hidden | No |
| `group_recurring` | My groups | No |
| `activity_log` | My groups. A reminder only by its two people | No |
| `budgets`, `recurring_expenses` | Own | Own |

"No" means the write permission is never granted, so an RPC is the only way in.

One column is hidden even from members: how far someone has read (`last_read_activity_id`, and `updated_at`, which changes with it). Selecting every column of `group_members` is therefore refused.

### RPCs

Each one checks `auth.uid()` and membership, has a fixed `search_path`, and has public execute revoked.
Money RPCs lock the group row, so two changes at once cannot break a balance.

| Area | Functions |
|---|---|
| Groups | `create_group`, `update_group`, `add_guest`, `remove_member` (also used to leave), `set_group_budget`, `set_usual_split` |
| Invites | `create_invite`, `revoke_invites`, `preview_invite`, `join_group` |
| Expenses | `save_group_expense`, `save_personal_expense`, `delete_expense`, `restore_expense`, `generate_recurring` |
| Repeating bills | `repeat_expense`, `stop_repeating`, `group_repeats` |
| Settlements | `record_settlement`, `record_settlements` (several groups, all or none), `delete_settlement`, `restore_settlement`, `remind` |
| Importing | `import_records` |
| Comments | `add_comment`, `delete_comment` |
| Notifications | `my_notifications`, `mark_read` (one group, or all up to an entry) |
| Reading | `my_groups`, `my_circle` (friends in all groups), `group_balances`, `group_debts`, `group_stats`, `monthly_spending`, `daily_spending`, `export_spending` |
| Account | `delete_my_account` |

- **Retry:** saving the same id again returns the saved record and creates nothing.
- **Conflict:** an edit with an old `version` is refused with "This expense was changed by someone else, or on another device".
- **Error codes:** `SK001` to `SK012`, listed at the top of the groups, settlements and group extras migrations. The app turns each into a sentence.

### Storage

- `receipts`: private, 300 KB limit, images only, path `{group_id}/{expense_id}/{file}`. Only group members can read, add or delete. Opened with short signed URLs.
- `avatars`: public by link, random file names, writable only in your own folder.

### Realtime

Only `activity_log` is published. Every group change adds a row there, so an open group needs one subscription. When a row arrives, the app reloads that group's data and says what happened.

- The server checks the read policy for every listener. Strangers and people who left hear nothing.
- Only new rows are sent. For a deleted row the server cannot check who may hear of it, and would tell every listener its number.
- The app reloads the group each time the connection starts, so nothing is missed while it was gone.

### Notifications

They are read from `activity_log`: what others did, in groups you are in, since you joined. Each member row remembers how far that person has read. The bell is updated once a minute while the app is open. Push notifications to a closed app need Firebase and are not built.

### On the device

- **The app itself** is kept by a service worker, so it opens without a connection. With a connection, the page comes from the server, so whoever opens the website gets the newest version. The kept version opens if the server is down or takes longer than 3 seconds.
- **A page that stays open** looks for a new version when the user comes back to it, and every hour. It loads it by itself on coming back. While a form or a dialog is open it asks first, because loading the page again would empty it.
- **Loaded data** is kept in IndexedDB for up to 14 days, for one person, and deleted when they sign out. It is shown until the server has answered.
- **Offline is read-only.** A change is refused with a message. Nothing is queued, because a change that arrives hours late could hit an expense that others have changed.
- **A server that does not answer** has its own message. That includes a paused free project (status 540).
- Receipt photos are not kept.

## 6. Sign-in

- **Google on Android:** the browser of the phone opens with PKCE and returns through `app.splitmaar.expenses://auth/callback`. Google itself redirects only to Supabase's https address.
- **Email code first:** a new user enters an email, types the emailed code, and only then chooses a username and password. "Forgot password" works the same way. Codes, unlike links, also work in the Android app and on another device.
- **Why in that order:** someone could register your address first, with their own password. Supabase discards that password in the two flows the app uses, but not when a password sign-up is repeated through the API. The database therefore discards any password set before the address is verified.
- **"Confirm email" must be on.** If it is switched off by mistake, email sign-ups are refused.
- **Username or email:** Supabase signs people in by email. `login_email` turns a username into its email, only for someone who gives the right password, with 10 tries per 15 minutes.
- **Email needs custom SMTP.** Without it, only Google sign-in works for other people. The README explains the free Gmail option.

### UPI

- The QR code follows NPCI's "UPI Linking Specifications" 1.6: `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…`.
- There is no button that opens a UPI app with the payment filled in. Clause 7.9 of NPCI's [UPI Consolidated Circular](https://www.npci.org.in/uploads/UPI_Consolidated_Circular_f9c023a0ef.pdf) (18 September 2026) says that such payments between people are not allowed, and PhonePe refuses them. On a phone, people copy the UPI ID and pay to it in their UPI app. The Android app lists the UPI apps on the phone and opens one like its icon does.
- "Pay with Google Pay" hands Google Pay a picture of the QR code, and it opens the payment filled in. The Android app gives it straight to Google Pay. The website opens the share menu on Android phones, and the user chooses Google Pay there. NPCI allows that between people up to ₹2,000. PhonePe takes such a picture as a photo for a chat (both tried on a phone on 1 January 2027), so there people copy the UPI ID.
- "Settle up" at the top of a group starts with the most the user owes to one person. When something is missing, the form says what: an amount, or the UPI ID of the other person.
- When a code carries an amount, the UPI app must not let the payer change it. For a partial payment, change the amount in Splitmaar first.
- Splitmaar cannot see whether a payment worked. After the UPI ID is copied it asks, and records only on "Yes". The question is kept on the phone, because the phone may close Splitmaar in the meantime.

## 7. Choices I made

Tell me if any of these is wrong.

1. A "friend" is someone you share a group with. The Friends screen adds up all groups; there are no friend requests. "Split with one person" makes a two-person group.
2. Group expenses use the default categories. Custom categories are private to you, for personal expenses and budgets.
3. Recurring expenses are created when you open the app, including any missed dates. Those of a group are created when any member opens it.
4. A budget is one monthly limit that repeats. It counts your share of group expenses.
5. Currencies: INR, USD, EUR, GBP, AED, SGD. All have two decimals.
6. Settlements can be recorded or deleted, not edited.
7. To claim a guest, the group sends that guest's own invite link. A guest cannot be merged with someone who has already joined separately.
8. The QR code holds the invite link and is read by the phone's camera app. There is no scanner inside the app.
9. Archived groups are read-only until unarchived.
10. Notifications come from `activity_log`, so they need no extra table.
11. If an owner leaves or deletes their account, the longest-standing member with an account becomes owner. If nobody with an account is left, the group is deleted.
12. **Any member** can add, edit and delete group expenses, record and delete payments (also between two other people), switch "Simplify debts", add guests, invite people and stop invite links. The activity feed shows who did what, with the old and new amount. Confirmed by you.
13. **Only the owner** can change the group's details, archive it or remove someone else. Confirmed by you.
14. Removing someone stops all open invite links, so they cannot come back with an old one.
15. A change is refused if it would alter the balance of someone who has left.
16. Comments and the activity feed are part of phase 4.
17. Paying more than is owed is allowed, because people round up. The app points it out first, because it can also mean that the payment is already recorded.
18. Deleting a payment is refused if it was made by or to someone who has left.
19. After you leave a group, your own share stays in your totals and your CSV file, because you did spend it. The note and the group's name are no longer shown.
20. A recurring expense can start at most a year ago. Its first date and its rhythm cannot change: delete it and add a new one. A change counts from the next date on.
21. A recurring expense that you delete for one date is not created again.
22. Budgets and Insights work in one currency at a time. Nothing is converted there.
23. Removing a category of your own hides it from the list. Expenses that use it keep it.
24. Personal expenses have no receipt photo.
25. The category is suggested from what you type ("pizza" gives Food & dining) until you pick one yourself.
26. You are notified about what happens after you join a group, not before. Your own actions are never news to you.
27. Opening a group marks it as read. Opening the notification list marks everything in it as read.
28. The expense form asks the server for the current members before it opens. Someone who joined a minute ago would otherwise be missing from the split.

## 8. Facts about the services

- **Pausing:** Supabase says "a few" requests each day are typically enough. One daily ping may be too little, so the cron runs every 8 hours. This lowers the risk but does not remove it.
- **Built-in email:** 2 messages an hour, and only to your own project team.
- **Android build:** needs Android Studio 2026.1.4 or later and SDK 37. This PC has a 2021.3 Studio and SDK 36. GitHub builds the released app, so you need them only to run it from your computer.
- **Apps from outside the Play Store:** from January 2027, Google asks their developers to register, country by country. The README says how.

## 9. Added in phase 8

You asked me to choose the features. This is what was added, and how each one works.

| Feature | How it works |
|---|---|
| Friends across groups | One balance per person and currency, from all shared groups. One payment settles all of them, all or none |
| Quick add | Type "250 pizza yesterday", or paste a bank message. One-time codes and incoming money are refused |
| Reading a bill | The photo is read on the device and never sent anywhere. The first use loads about 7 MB from our own address |
| Sharing to Splitmaar | An installed app on Android appears in the share menu, for text and photos |
| Another currency | The rate comes from Frankfurter (central bank rates, no key) or is typed. It is asked for two currency codes and a date, nothing else |
| Bills that repeat in a group | Each new one copies the latest, so a changed rent is changed once. A bill waits if someone on it has left |
| Undo and history | A deleted expense or payment can be brought back. Each expense lists who changed what |
| Usual split | "Shares" or "percentage", for example 60/40. New expenses start with it |
| Group budget | One amount, with or without a last day |
| Statistics and trip picture | By category, person and time. The picture for sharing is drawn on the device |
| Who pays next, and the wheel | Whoever owes the group most, or by chance |
| Asking for money | A ready message with the amount and UPI ID for any chat app, or a reminder inside the app |
| Import from Splitwise | The CSV file of one group. A currency is one group; the others become guests |
| Looking ahead | Bills of the next 30 days, a forecast for the month, and what is safe to spend each day |
| Insights | A calendar of spending, and what changed since last month |
| Smoothness | Screens load ahead, moving screens, keyboard shortcuts, vibration on phones, a number on the app icon |

### Choices for these

1. The balance with a friend uses each group's own rules, "Simplify debts" included. It is therefore the same as the sum of what the groups show.
2. Any member can set the budget and the usual split, stop a repeating bill, and bring back a deleted record. The activity feed shows it.
3. A reminder is seen by two people only, and can be sent once in 20 hours for each person.
4. A group's own currency is the only one that counts. What was paid in another one is kept beside it.
5. Repeating a bill begins with the first date after today. Earlier dates are not filled in.
6. The forecast looks at the same days of the last three months. For a new user it starts on the fifth day of the month. It is rounded, because it is a guess.
7. Archiving a group stops the bills that repeat in it.

Not built: push notifications to a closed app (needs Firebase), other languages, fingerprint lock, tracking income, and changes while offline.

## 10. Added in phase 9

| Part | How it works |
|---|---|
| Android app | The same screens as the website, packed into the app. It talks to Supabase directly |
| Sign-in with Google | In the phone's own browser, because Google refuses windows inside an app |
| Photos | Android's own camera app and photo picker, so the app asks for no permission |
| Sharing to Splitmaar | Text and photos from any app open "Add an expense" |
| Invite links | Open in the app if it is installed, otherwise on the website |
| Files | CSV files go where the user chooses. Texts and pictures go to Android's share menu |
| New version | The app asks GitHub once a day and shows a notice. The website has the download button |
| Every pull request | Types, lint, unit tests, database tests, build, browser tests on phone and computer size |
| Every change on `main` | The same checks, then migrations, then the website |
| A tag like `v1.2.0` | A signed APK under Releases. The build stops if the key is not the one the website names |
| Every week | An encrypted backup, kept for 90 days |

### Choices for these

1. **The app id is `app.splitmaar.expenses`.** It cannot change after the first release: Android would see a different app.
2. **The repository is public.** Friends can then download the app from it, and the checks are free. In a private one the website and the app leave out the download button and the notice.
3. **Migrations run by themselves** when `main` is deployed, before the website changes. So a migration must also work with the version of the app that people still have. Add first, and remove in a later release.
4. The signing key and its password are GitHub secrets. The only other copy is yours.
5. A backup holds the data and the accounts, but no photos.
6. The website allows scripts only from its own address, and connections only to Supabase, Frankfurter and GitHub.
7. The Android app is not backed up to the Google account of the phone, because it holds the sign-in.
