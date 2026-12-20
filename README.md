# TrackTheEvent

[Open TrackTheEvent](https://tracktheevent.pages.dev/) · [Organizer workspace](https://tracktheevent.pages.dev/work) · [My passes](https://tracktheevent.pages.dev/passport)

Create a private event, share its invitation link, reserve seats and verify attendance before issuing certificates. This repository uses a React client and a Supabase project. There is no separate application server to run. All prices are in Indian rupees. **Every payment is simulated.**

See [deployment and test notes](DEPLOYMENT.md) for the verified scope and current limitations.

## Architecture

```mermaid
flowchart TD
    Organizer["Organizer or staff"] --> Client["React and Vite"]
    Visitor["Guest or attendee"] --> Client
    Client --> Auth["Supabase Auth"]
    Client --> API["PostgREST invoker functions"]
    API --> Private["Private tte schema in PostgreSQL"]
    Client --> Files["Supabase Storage"]
    Private --> Changes["Realtime invalidation"]
    Changes --> Client
    Jobs["Scheduled maintenance"] --> Private
    Client --> Draft["Draft assistant Edge Function"]
    Draft --> API
    Draft --> Gemini["Optional Gemini API"]
```

| Path | Responsibility |
| --- | --- |
| `src/main.tsx`, `api.tsx`, `model.ts` | React Router, Supabase sessions, TanStack Query, input controls and types |
| `src/Editor.tsx`, `Seats.tsx` | Event editor, forms, SVG seating layout, venue templates and adjacent seat selection |
| `src/Book.tsx`, `Passes.tsx`, `pdf.ts` | Registration, holds, checkout, QR passes, passport, receipts and certificate verification |
| `src/Work.tsx`, `Manage.tsx`, `Scan.tsx`, `reports.ts` | Workspaces, team permissions, Recharts, reports and ZXing scanner |
| `supabase/migrations` | Schema, privileges, transactional functions, pgvector search, Realtime, Storage and maintenance |
| `supabase/functions/assistant` | Authenticated draft generation with a rules-based fallback |
| `tests` | Vitest, PostgreSQL integration tests and Playwright browser flows |

### Start locally

Use Node.js 24 and npm. Linux, macOS and Windows can run the web app. The disposable database test script uses Bash and PostgreSQL binaries.

```bash
git clone https://github.com/Jishnu-ms/TrackTheEvent.git
cd TrackTheEvent
npm ci
cp .env.example .env.local
# Fill in the two public client settings before starting Vite.
npm run dev
```

Open the URL printed by Vite, typically http://localhost:5173. Use your project's **Connect** panel for the URL and publishable key. Every VITE variable is readable by visitors. Never put a Postgres password, database URL, service-role key or model key there.

| Variable | Location | Value |
| --- | --- | --- |
| VITE_SUPABASE_URL | Browser build | https://nnquiyhcwkvmohflqbpa.supabase.co for this installation |
| VITE_SUPABASE_PUBLISHABLE_KEY | Browser build | Project publishable key |
| VITE_GOOGLE_LOGIN | Browser build | Only set true after configuring Google OAuth in Supabase |
| GEMINI_API_KEY, GEMINI_MODEL | Edge Function secrets only | Optional rotated key and available free-tier model ID |
| ALLOW_GEMINI | Edge Function secret | Off by default. Explicit true enables sending prompts to Google |
| APP_ORIGIN | Edge Function secret | Exact deployed site origin, without trailing slash |

### Set up a fresh Supabase project

The existing TrackTheEvent project already has migrations. Never rerun its initial SQL manually. For a separate installation, provision an empty free Supabase project, edit the project ref in the CLI config and use a current Supabase CLI. Check the organization, project ID and migration list before applying changes. Supply credentials at the secure CLI prompt.

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase migration list
supabase db push
supabase functions deploy assistant
```

The migrations require PostgreSQL 15+ and pgvector in the extensions schema. On Supabase they also register a one-minute pg_cron job. Confirm the job named `tte-maintenance` appears in Cron, the `tte-brand` and `tte-forms` buckets exist, and `public.tte_updates` is in the Realtime publication. The empty database is the correct starting state. Test fixtures are generated only inside a disposable cluster.

In **Authentication → URL Configuration**, set the site URL to the real deployed origin. Allow the site's /work, /login and /reset paths and localhost development equivalents. Add precise additional redirect paths for custom login journeys. Keep email confirmation on. Configure custom SMTP before onboarding external users. The built-in mail service limits recipients to the project team. Set up Google OAuth separately if desired. Never make user metadata an authorization source.

A platform administrator must be provisioned by a trusted database operator after the intended user verifies their email and opens Workspace. Confirm the exact account UUID before running a parameterized update of `tte.people.administrator`. No user is automatically promoted. Review admin privileges periodically.

### Use the app

1. Sign in and open **Workspace**. Create a private organization. The workspace selector switches between organizations you own.
2. Create an event. Input times use the device time zone. The selected display zone controls visitor-facing time. Add recurring sessions as separate schedule entries. For multi-day events, add breaks covering overnight gaps and every interval that should be excluded.
3. Set category windows, prices, capacity, checkout limits, approval, waitlist, promo code and any custom questions. Guest bookings support name and email. Private file answers require an authenticated account. Upload public branding only. Avoid uploading a sensitive signature.
4. For assigned seating, add a row, label sections, set a surcharge, block seats and place venue objects. Table shapes are markers. Add bookable seats around them. Use distinct seat labels. Save a template to reuse it across events.
5. Set certificate rules. Default eligibility is 100% verified duration with zero grace. Mark mandatory sessions explicitly. A zero-minute session accepts a checkpoint or positive timed session attendance. A timed one needs session entry and session exit. Assign a signatory, review the draft, save, preview and publish.
6. Open the event in **Workspace** and choose **Copy invite link** or **Share** for a QR code. Every event requires a complete link including its #invite fragment. Old public and unlisted URLs need to be shared again. Anyone with the link can forward it. Enable organizer approval for more control. **Share → Replace invitation link** invalidates the old invitation and its QR code. Existing booking links, admission passes and certificates remain valid.
7. Attendees can register as guests or sign in first. Choose a ticket, add group members, select seats, and reserve. Save the private booking link immediately. It controls the whole group. Signed-in buyers also see the booking under **My passes**. Approval and waitlist bookings should be revisited via that link. There is no automatic ticket email in this build.
8. Confirm a free booking or choose a simulated method. The server calculates the charge and enforces one transition from a valid hold. No card details are collected. Failure releases the seats. Cancellation of a confirmed paid order records a simulated refund. Holds begin at reservation and last up to ten minutes. Waitlist offers last up to fifteen minutes.
9. Under **Team**, assign a verified email and allowed actions, then privately share the workspace link. Staff open Workspace to accept the assignment. **Scanner** requires HTTPS or localhost for camera access. Select a gate and action before scanning. Session exit must precede gate exit. The same QR handles verification, entry, exit and food. A rotating pass must stay online.
10. After the event, maintenance evaluates eligibility. View a pass again to refresh it. Only an eligible, confirmed ticket gets a certificate. A missing exit never earns full attendance. Review disputed records under **Attendees → Manage**. Corrections require a reason and are logged. Revocation prevents scheduled reissue. Explicit reissue changes the certificate ID.
11. Use **Overview** to compare registrations and simulated revenue. **Attendees** supports filtering, CSV and Excel exports. A group booking total appears on each member row. Deduplicate by order ID before summing totals. Announcements appear on pass pages.

### Data and authorization

The exposed invoker RPCs are `public.track(op,p)` and `public.knowledge(op,p)`. Payloads use JSON. Internal functions use a fixed schema search path. Client roles have no direct access to the private tables. Deny-all RLS is intentional. Server functions verify identity, organization ownership, assignment, ticket capability or invitation for each operation. The Realtime table exposes an event ID and change timestamp only. It never contains the attendee list.

| Operations | Required authority and input |
| --- | --- |
| discover, event, verify | Discovery always returns an empty array. Event lookup requires the slug and matching invitation. Verification requires a certificate ID |
| home, profile, org, workspace, passport | Verified user and matching buyer or workspace owner |
| save, state, invite, remove, notice, dashboard | Event owner. Use org for save and event UUID for existing event actions |
| renew_invite | Verified event owner, event ID and current invitation code. Only the invitation changes |
| reserve | Event ID, matching invitation code, category key, guests, answers, optional promo and waitlist consent. Returns a private access capability |
| pass, pay, cancel, feedback | Buyer or private access UUID. No real gateway, signatures or webhooks |
| approve, reject, transfer, correct, review, revoke, reissue | Owner and matching order or ticket |
| scan | Event ID, opaque token, gate, action, and optional session. Requires assigned scope or ownership |
| knowledge | add, list, delete and draft require the owner. ask checks event visibility, chat enablement and code |
| admin | Explicit administrator only. Account suspension, workspace freeze, reports and registration controls |

Use the Supabase JS client with `client.rpc('track', { op: 'event', p: { slug, code } })`. Never record ticket tokens, private links or user credentials in telemetry. Realtime invalidates the event view and periodic fetches provide a fallback. Per-event row locks serialize capacity changes. Unique indexes protect active seats and duplicate email rules. Multiranges merge overlapping closed intervals, subtract breaks and intersect timed session attendance with gate attendance. Verify any coverage gap manually. Scans prove interactions at checkpoints, not continuous physical presence.

### Document search and assisted drafts

Enable Q&A in Basics. Under Settings, upload approved text or a text-based PDF. The browser parses PDFs with PDF.js. Search uses overlapping text chunks, deterministic hashed word-feature vectors and pgvector cosine distance, with a lexical filter. Only event-scoped excerpts and source labels are returned. No cross-event conversation store or model-generated factual answer is used. Scanned images need OCR before upload. All invited visitors can read the approved material.

Gemini is optional. The function checks the caller's Supabase JWT and workspace ownership through a database RPC. Default mode uses a simple extractive template. When configured, only the organizer's prompt is sent to Google. Zod checks the proposed output before it can populate a draft. Publishing always requires human action. Verify [Gemini terms](https://ai.google.dev/gemini-api/terms), audience restrictions and a no-billing project before enabling it. Do not enable this integration for services directed toward or likely to be accessed by children. Free-tier prompts may be used for product improvement. Use the manual editor for sensitive information.

### Verify locally

```bash
npm run build
npm test
# Run as a non-root user. Put initdb, pg_ctl and psql on PATH.
# Install the vector extension for your local PostgreSQL version.
bash tests/local.sh npm run test:db
npx playwright install chromium
bash tests/local.sh npm run e2e
```

The script starts an isolated loopback-only test cluster, installs minimal Auth and Storage fixtures, applies the migrations and removes the cluster on exit. It ignores DATABASE_URL. Never run tests/auth.sql on a real project. Playwright uses the production build with an intercepted test login and a local SQL bridge. It does not send verification messages or use the live project. Set CHROMIUM_PATH when using an existing browser executable. To change the test port set TTE_TEST_PORT.

### Deploy on Cloudflare Pages

The current site uses Cloudflare Pages Direct Upload. A push to main does not trigger a release. Rebuild with the correct client values and upload the contents of dist to the existing project after tests pass. For a new site, use the Pages free plan. Connect only this repository, select main, use Node 24, build with `npm ci && npm run build` and publish `dist`. Set the two VITE client variables before the first build. For Direct Upload use the built dist directory as the site root. There is no top-level 404.html so Pages can route deep links to the SPA. Configure Supabase redirects after the origin is assigned. Test the invitation gate, private links, recovery, camera access and a certificate check from a second device.

See [Cloudflare limits](https://developers.cloudflare.com/pages/platform/limits/), [Cloudflare terms](https://www.cloudflare.com/terms/), [Supabase quotas](https://supabase.com/pricing) and [SMTP constraints](https://supabase.com/docs/guides/auth/auth-smtp). At review time Pages Free supported 500 builds per month. Supabase Free listed 500 MB database, 1 GB object storage, 5 GB uncached egress and 50,000 monthly active users. Inactive projects may pause after a week. Free quotas and terms can change. Keep billing disabled, watch provider usage and pause registration before capacity is exhausted. The app does not purchase upgrades.

### Troubleshooting

- **No confirmation email** — check SMTP, recipient restrictions, rate limits and spam. Do not disable verification as a workaround.
- **Invitation required** — ask the organizer to check the event is published and copy the full current link from Workspace. Events never appear on the homepage.
- **Scan fails** — check event assignment, gate sequence, time window, selected session, device connectivity and whether a dynamic pass expired.
- **No certificate** — inspect closed intervals, required checkpoints, overnight gaps, grace settings, approval and revocation. Check Cron execution history.
- **Seat appears held** — refresh availability and wait for the server deadline. A new booking attempt also removes expired holds.
- **Storage error** — sign in, verify the MIME type, keep files under 2 MB and check the account's upload count.
- **Build fails** — check Node version, install the lockfile with npm ci and use the current project settings. Do not commit .env.local.
