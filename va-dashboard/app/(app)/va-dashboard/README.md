# VA Workspace — internal VA dashboard (replaces the locked Notion)

Next.js (App Router) + Upstash Redis, built to deploy on Vercel with no code changes.
Dark Notion-style UI. All times are stored in UTC and shown in **America/New_York (ET)**.

A login wall covers every page and API. Unauthenticated visits to `/` (and every other page) go to `/login`. APIs return 401 until you sign in.

## Deploy to Vercel (no terminal)

1. Unzip this project.
2. Create an empty GitHub repo.
3. On the "uploading an existing file" page, open the unzipped folder, select **ALL** its contents (files **AND** folders), and drag them into the page in **Chrome or Edge**. Dragging keeps the folders; the "choose your files" picker does not. Then commit.
4. Check that the folders (e.g. `app/`) show on GitHub.
5. vercel.com → **Add New** → **Project** → import the repo → **Deploy**. The first deploy may fail without Redis, and that's expected.
6. Project → **Storage** → add **Upstash Redis** (free) and connect it to the project. This auto-injects `KV_REST_API_URL` and `KV_REST_API_TOKEN` (the app also accepts `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`).
7. **Settings** → **Environment Variables**: add these three for Production (tick Preview too if you use previews):

   | Name | Value |
   |---|---|
   | `ADMIN_USERNAME` | the admin login name you choose (e.g. `kemj`) |
   | `ADMIN_PASSWORD` | a strong password you choose — use a password generator |
   | `SESSION_SECRET` | any long random string (at least 32 characters); a password generator is fine |

   These live only in Vercel — never in the repo, the zip or chat. **Admin credentials = whatever you set here.** To change them later, edit the variables and redeploy (changing `SESSION_SECRET` signs everyone out). `ADMIN_NAME` is optional and defaults to `KemJ`.
8. **Redeploy**.
9. Log in at the `.vercel.app` URL and add VAs in **Operations → VA Master List**.

### Troubleshooting

- **Blank page or 404 after import:** GitHub's "choose your files" picker flattens folders, so routes like `/app` go missing. Delete the files in the repo and upload again by **dragging the folder contents** in Chrome or Edge, then confirm `app/`, `lib/` and `components/` appear as folders on GitHub, then redeploy.
- **Redis error / "Redis is not configured":** the app will not run on Vercel without Redis, because serverless disk is not persistent. Add the Upstash Redis integration (step 6) and redeploy (step 8).

## How to add VAs
Sign in as admin → **Operations → VA Master List → + Add VA**. Enter name and username (3–40 chars: letters, numbers, `.` `_` `-`), optionally role, hourly rate, start date, timezone, notes. Leave the password blank to auto-generate one; it is **shown once** in a popup — copy it to the VA. The VA gets an auto VA ID (`VA-001`, `VA-002`…).
On the same page the admin can: edit name / hourly rate inline (Enter or click away), edit every field via **Edit**, **Reset password** (new temporary password shown once), **Deactivate / Reactivate** (a deactivated VA is locked out immediately, history is kept).
Passwords are hashed with scrypt. The admin account exists only in env vars (not in the database) and cannot be edited in-app.

## Page map
Sidebar order (matches the old Notion, plus the new sections). **VAs see only the three items marked "VA + admin".** Everything else is hidden from VAs and blocked server-side (pages 404, APIs 403).

| Sidebar | Route | Who | What |
|---|---|---|---|
| ⏱️ Time Bank - VAs | `/time-bank` | **VA + admin.** VA: own clock in/out + own history only. Admin: who's clocked in now + full history | One-button Clock in/out (double clock-in blocked), history with VA + date filters, CSV, admin add/edit/delete entries, total-hours stat |
| ⚡ Spark Codes | `/spark-codes` | **VA + admin.** All view/add; edit/delete own (admin: any) | Code, label, offer, geo, tags, notes, added by (display name), date; search + tag filter; 📋 one-tap copy |
| 🏆 Winners Board | `/winners` | **VA + admin.** All view/add; edit/delete own (admin: any) | Cards: title, offer, geo, Spark code (optional link to a Spark Codes entry), link/thumbnail, metrics notes, why it won, tags, "Added by" (display name) |
| 🃏 Display Cards | `/display-cards` | admin | Image (URL or upload) and/or link, name, notes, Active 🟢 / Inactive 🔴 one-click optimistic toggle, All/Active/Inactive filter, search |
| 🛬 Landing Pages | `/landing-pages` | admin | Same board component |
| 🕵️ Spark Spy | `/spark-spy` | admin | Markdown page |
| 🏢 Business Center | `/business-center` | admin | Markdown page |
| 🎬 Clip Library ▸ 🎞️ Background Videos | `/clip-library`, `/clip-library/background-videos` | admin | Expandable sidebar item; Markdown pages |
| 💬 Team Telegram Chat | `/telegram` | admin | Link button + Markdown |
| **OPERATIONS** *(admin only — hidden from VAs, 404 server-side, APIs return 403)* | | | |
| 🗂️ Time Tracking - Master | `/ops/time-tracking` | admin | Every VA's clock-ins/outs; filter by VA + date range; edit/fix/add/delete; CSV; total-hours stat |
| 👥 VA Master List | `/ops/va-master-list` | admin | VA ID, name, username, role, status, start date, hourly rate (admin-only), timezone, notes; create / edit / deactivate / reset password |
| 💵 Payroll Dashboard | `/ops/payroll` | admin | Weekly / Biweekly / Monthly / Custom period; per VA: ID, name, rate, tracked hours, amount owed; grand total; open shifts listed separately; CSV |
| 📡 Monitor VAs | `/ops/monitor` | admin | Who's clocked in, since when, running timer; clocked-out VAs with last clock-out and last seen; auto-refresh every 30 s; today's total hours |

### Payroll rules
* Only **completed** shifts count. Open shifts are listed under the table ("not counted") and excluded from totals.
* A shift belongs to the period of its **clock-in date in New York time**.
* Hours per VA are rounded to 0.01 h first; owed = hours × rate (rounded to the cent), so the numbers on screen multiply out. The grand total is the sum of the rows. A VA with hours but no rate shows "not set" and adds $0 to the owed total.
* Weekly = Mon–Sun. Biweekly = 14-day blocks anchored on Monday 2024-01-01 (stable). Monthly = calendar month. Use ‹ › to move between periods.

## Permissions summary
* **Admin:** everything, including VA create / deactivate / reset in the VA Master List.
* **VA:** only Time Bank (own clock in/out and own history), Spark Codes, and Winners Board. They cannot see or reach Display Cards, Landing Pages, Spark Spy, Business Center, Clip Library, Telegram, Operations, other VAs' rates / hours / time entries, payroll, or admin settings — in the sidebar, the pages, or API responses. "Added by" on Spark Codes and Winners is a display name only.
* Enforced by a Node proxy login wall (`proxy.js`) plus server-side checks in every API (`lib/api.js`) and admin pages (`lib/guard.js`). Session = HMAC-signed `httpOnly`, `SameSite=Lax` (and `Secure` on https) cookie, 7 days. VA accounts are re-checked on every request, so deactivation is immediate. Mutations also check the `Origin` header.

## Local development (dev-only store)
```bash
npm install
export ADMIN_USERNAME=admin ADMIN_PASSWORD='choose-one' SESSION_SECRET="$(openssl rand -hex 32)"
npm run dev          # http://localhost:3000
```
With no Redis variables the app uses an **in-memory + `.data/dev-store.json` store — DEV ONLY**, flagged with a warning in the sidebar, and it refuses to start that way on Vercel.

## Tests
```bash
npm run build
npm run test:unit    # payroll math, periods, ET/DST conversion, CSV, markdown escaping
npm run test:e2e     # playwright-core + /usr/bin/google-chrome; starts the app with throwaway credentials, saves screenshots to /workspace/va-dashboard-shots
```

## Where things live
`lib/` store (Redis/dev), auth, payroll math, time/ET helpers, nav · `app/api/**` REST routes · `app/(app)/**` pages · `components/**` UI · `proxy.js` login wall · `app/tokens.css` **all design tokens (colors, spacing, type) in one place** · `app/globals.css` components.

## Known limits
No login rate-limiting beyond a 600 ms delay on failures; VAs can't change their own password (admin resets it); the Operations pages' data is not paginated (fine for a small team); uploaded Display Card images are resized in the browser and stored as data URLs in Redis (keep them small; an image URL is preferred).

## Team Chat ↔ Telegram

Team Chat (sidebar, VAs + admin) syncs both ways with one Telegram group through a bot.
Setup is done once by your assistant via the admin-only /api/telegram/setup endpoint: add `TELEGRAM_BOT_TOKEN` in Vercel and redeploy, click
**Connect webhook**, add the bot to the group as admin, send a message there, click **Use this group**.
VAs link their Telegram once from Team Chat (`/link CODE`). Text only; ~20 bot messages/minute per group.
