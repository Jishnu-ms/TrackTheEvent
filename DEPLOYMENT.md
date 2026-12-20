# Deployment and verification record

20 December 2026 · [Live site](https://tracktheevent.pages.dev/) · [Original deployment revision](https://github.com/Jishnu-ms/TrackTheEvent/commit/eff05e4be22bb4a23c74af3571f0d6cdb8b9d5bf)

## Hosted services

| Check | Result |
| --- | --- |
| Supabase | Jishnu organization, Free plan, project nnquiyhcwkvmohflqbpa in eu-central-1. Project reported healthy |
| Database | Five tracked migrations applied, including the invitation rules for all new and existing events |
| Auth | Email sign-up enabled, confirmation required. Google disabled at inspection. Delivery to outside addresses has not been verified |
| Storage | Public tte-brand and private tte-forms present. File access and MIME restrictions configured. Live upload and signed download still need a signed-in test |
| Realtime | tte_updates in supabase_realtime. Two-device hosted synchronization still needs verification |
| Maintenance | One-minute job installed. Hosted execution history reported success |
| Security | No Supabase security warnings after hardening. Private tables intentionally have deny-all RLS with no direct data policies. Anonymous checks denied direct ticket reads, order updates and maintenance execution |
| Public API | Discovery returned HTTP 200 with an empty result after the invitation migration. The live event access check rejected a blank code and accepted the matching invitation. Unknown certificate lookup returned no certificate. No production test orders or demo events were inserted |
| Edge Function | assistant active, missing authorization returned HTTP 401. Function validates the caller through the ownership RPC. No Gemini secret configured |
| Frontend | Cloudflare Pages Direct Upload hosts the production build. No Git auto-deployment configured |
| Money | INR simulation exclusively. No payment-provider accounts, merchant keys, live charges or upgrades created |

## Public URL verification

At the original deployment, the root, /login, /work, /passport, /reset and /verify/unknown returned HTTP 200 and matched the local production index byte-for-byte. The main JavaScript and CSS bundles also matched. These are route and artifact checks. They do not verify a signed-in session or recovery email.

## Local checks

- Seven Vitest cases cover group seat suggestions, normalization, validation and default policy.
- Ten integration tests execute the SQL migrations against disposable PostgreSQL 16 with pgvector and isolated identities. Tests cover staff permissions, tenant and document isolation, link-only registration, invitation replacement, concurrent seat and capacity contention, expired holds, duplicate orders and scans, approval, refunds, waitlists, coupon limits, re-entry, breaks, missing checkout, timed sessions, review, revocation, rotation and eligibility.
- Two Chromium Playwright scenarios exercise a responsive homepage without event discovery plus a workspace-to-certificate workflow. Browser tests replace Supabase Auth and network transport with controlled fixtures. The RPCs run in PostgreSQL. They use manual QR token input, verify PDF file headers and move the test event boundaries to the recorded scans. Physical scanning, real-time scheduling over a full event and live email confirmation are separate release checks.

## Remaining release checks and limits

1. Configure Auth redirects for the Pages origin. Test sign-up, verification and recovery with custom SMTP. Confirm delivery to an external attendee.
2. Verify a real device camera, interrupted connections and staff assignments on separate devices. The scanner requires connectivity. Independent offline scanning and encrypted offline synchronization are absent.
3. Verify cross-device inventory under sustained load and provider quotas. The current event-level lock favors consistency over throughput. Dashboard data is fetched for an event and paginated in the browser. A larger rollout needs server-side paging, retention policies, stronger abuse controls and monitoring.
4. Treat Gemini as disabled. Draft templates and private pgvector-based lexical retrieval work independently of model access. The Q&A interface returns excerpts, not generated multi-turn answers. No LLM conversation archive, predictive model or semantic embedding provider has been validated.
5. Booking notifications and invitations use copyable links, pass announcements and in-app status refresh. Outbound ticket delivery, automated offer emails and custom SMTP setup are incomplete. Group bookings have one shared link and passport owner. There is no separate team-management portal for each member or public achievement profile.
6. Templates support text, branding and signatory images. There is no arbitrary certificate background editor. PDF rendering uses the browser's available fonts. Only administrators with database access can bootstrap platform administrators. Organizer account deletion is blocked while owned events remain. A full retention, redaction and ownership-transfer workflow remains necessary.
7. No live Razorpay orders or webhooks exist. Payment signatures and gateway reconciliation are outside simulation mode. Use no actual payment information.
8. Rotate credentials shared outside a secrets manager before enabling optional external integrations. Never commit private credentials. Configure only the publishable client values on the frontend.

This is a tested implementation with release work outstanding. It has not been certified for production use.
