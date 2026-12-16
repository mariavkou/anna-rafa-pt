# Anna Rafailidou — Training website

React + Vite, with a homepage, a customer `bookings.html` page, and a separate `admin.html` workspace for Anna. The production base path remains `/anna-rafa-pt/`.

```sh
npm install
npm run dev
npm run build
npm run test:booking
```

## Try the booking calendar now

Without Supabase environment variables, the booking page is an explicitly labelled **local preview**. Select Online, Individual, Duo, or Group; select a package; choose one or more dates; and save the bookings. The balance and bookings persist in this browser. Selecting the same usable package again does not replenish credits.

Open `http://localhost:5173/anna-rafa-pt/admin.html` (or the “Open admin preview” link on the customer page), then click “Open local admin preview”. The separate workspace lets you create, confirm, edit, cancel and delete bookings, enter customer names without login accounts, and add/edit/block availability. Hover a calendar slot to see customer names, or click/tap it to open the roster. This preview is deliberately unprotected sample data; real password sign-in requires Supabase. Personal and Duo appointments share availability; group sessions have six places. No real availability, emails, payment or shared customer data is used. Example slots cover six weeks starting from the preview's initial week. Preview data uses the `anna-booking-preview-v1` localStorage key and is independent of the old prototype.

## Connect a new Supabase project

1. Create a new Supabase project. In its SQL editor run each SQL file in [supabase/migrations](supabase/migrations) in filename order, once each. Start with `202611200001_booking.sql`, then apply `202611200002_group_member_offer.sql` `202611200003_admin_bookings.sql`, `202611200004_hourly_availability.sql`, and `202611200005_group_schedule.sql`. Apply only the migration files your project has not run yet. This creates the product catalog, customer profiles, package balances, slots, bookings, permissions and transactional booking functions. The admin page fills each viewed week with future hourly availability from 09:00 to 20:00 inclusive (last session ends 21:00), on all seven days. Group hours are Monday 12:00/18:00, Wednesday 12:00, and Friday 12:00/17:00, with six places each. Empty personal defaults at these times are corrected to group slots; existing bookings, blocked slots and off-hour appointments are preserved. Past hours are shown as inactive cells rather than published for booking.
2. Copy `.env.example` to `.env.local`. Fill in your project URL and public publishable key. These values are included in the browser bundle by Vite; never use a secret or service-role key. Local environment files are ignored by Git.
3. In Supabase Authentication, enable email/password authentication and email confirmation; configure the site URL for your environment. For development this is `http://localhost:5173/anna-rafa-pt/`; use the actual HTTPS URL for production. Configure email delivery before inviting customers. Users confirm their email, then return to the booking page and sign in.
4. Restart `npm run dev`. The booking page now uses Supabase with **no fallback to example data** after connection or permission errors.
5. Create Anna's account through the booking page and confirm its email. Then, as the Supabase project owner, grant that specific account the admin role in the SQL editor:

   ```sql
   update public.profiles
   set role = 'admin'
   where email = 'REPLACE_WITH_ANNA_ACCOUNT_EMAIL';
   ```

   Customers cannot grant themselves this role. The separate admin page and admin database functions require this role. Customers cannot access the admin data or tools by navigating directly to the URL. No admin password is stored in the site source; Anna signs in with her Supabase account password.
6. Open `/anna-rafa-pt/admin.html`, sign in with Anna’s email/password, and open the calendar. Default hourly availability is created for the displayed week; you can block hours or change free slots to group classes. All entered dates/times are interpreted in **Europe/Zurich**, regardless of the browser timezone. Add any extra Personal/Duo or Group slots outside those defaults; overlapping hours are rejected. Blocking a slot stops new reservations but preserves existing bookings.
7. Test with a second, customer account. Select a package; Anna sees a pending request and activates it. Then the customer can select and request dates using its credits. These requests hold the selected places as pending bookings; Anna confirms them in her separate admin workspace. Package selection never charges a card or marks an invoice as paid.

For a hosted static build, set the same two public environment variables in its build environment before `npm run build`. No Node server is required by the deployed frontend; the shared backend is Supabase.

## Package activation and booking rules

- **Local preview:** selecting a package activates demo credits immediately so the complete calendar flow can be tried.
- **Connected customer account:** selecting a new package requests it. Anna activates it after agreeing the terms, without an online payment feature. An existing usable package is reused instead of granting more credits. The date picker unlocks only for active packages.
- Booking one Personal or Duo session uses one package credit and occupies the trainer's entire slot. A Duo package price covers both participants; the booking is held by the account that owns the package.
- Booking a Group class uses one group credit and one of six places. One account cannot reserve the same class twice.
- Choosing several dates requests **all or none** in one database transaction. Balance, package ownership, validity, future dates, matching format, and capacity are checked server-side.
- Group package validity begins at activation: 10 classes for 3 months; 20 classes for 6 months. Personal package expiry is currently unspecified, as on the pricing page, and should be agreed with Anna before launch.
- Cancelling a pending request returns its reserved credit. For confirmed bookings, customer cancellations at least 24 hours before the session return one credit; later cancellations consume it. Admin cancellations return the credit. Cancelling twice cannot generate another refund.
- Editing an admin booking keeps its package allocation consistent and validates the destination’s capacity, format and expiry. Confirming a pending booking never deducts a second credit. Deleting an active booking returns its reserved credit once and permanently removes the booking; cancelling preserves a cancelled record.
- The CHF 750 / 10-session Online Group member offer is selectable under Online Individual. Anna verifies eligibility (existing Online Group members attending at least twice weekly) before activating a live package, just like other package requests. The local preview allows it immediately for testing.


## Anna’s admin workspace

- The Calendar tab retains calendar management and package activation. The Customers tab lists registered and manually added customers, with name/email search, current/pending/past packages, dated booking history, and manual bookings. Selected future dates and available credits are shown separately; fully allocated packages stay current while future sessions remain. Past confirmed dates are not treated as proof of attendance.
- Customer summaries show packages expiring within 14 days and usable packages with 1–2 credits left. Expired credits are displayed but cannot be booked. No payment or attendance analytics are inferred.

- Password sign-in is handled by Supabase Auth; the database independently enforces the admin role for every admin operation. The static HTML sign-in shell is public, while bookings and customer data remain protected. The local sample-data preview is explicitly not password protected.
- Anna can create a booking for a registered customer or enter a customer name and optional email herself. Manually entered customers do not need an account. Saved customer names can be reused; editing a saved name updates that customer’s other bookings too. For manual Duo bookings, include both participants in the name field.
- Bookings can be pending, confirmed or cancelled. Pending and confirmed bookings hold capacity. The customer page no longer includes admin tabs or a role switch.
- For registered customers, Anna can optionally allocate an active package credit. Manual bookings can also be created without a package. Payments are not recorded or processed by these actions.
- Edit changes the customer, format, date/time, status and optional package allocation. Cancel keeps a record; Delete asks for confirmation and permanently removes it. Cancelled records can be deleted or rebooked as new bookings.
- Calendar hover text lists the slot’s customer names and statuses. Click/tap opens a modal with the roster, booking actions and availability editor. Close it with the Close button, Escape or a click outside; unsaved changes are discarded. Names from other customers are never included in the public calendar response.
- Manage bookings directly from the weekly calendar and slot modal. Admin slot queries include history; the public calendar only exposes recent/upcoming times and anonymous occupancy counts.

## Access and consistency

Customers can read only their own profile, packages and bookings. Public availability contains times and occupancy counts, with no participant identities. Admins can see customer records and manage the calendar. Client-side code cannot write roles, balances or bookings directly; mutations are restricted database functions. Row locks protect credits and group capacity, and an exclusion constraint prevents overlapping trainer slots. The UI refreshes every 15 seconds and on focus; confirmations always recheck current database state.

## Validation and remaining work

`npm run test:booking` covers package rules, credits, capacity, duplicate reservations, Duo occupancy, cancellation, moving, batch rollback, and Zurich daylight-saving boundaries in the local model. `npm run build` verifies all three frontend entry points. Admin lifecycle tests cover manually entered customers, pending capacity, edit/delete credit accounting, and roster privacy.

The SQL migration was also executed in embedded PostgreSQL, checking role/owner restrictions, package activation, credits, batch rollback, overlapping slots, capacity, moving and cancellation. To repeat this optional database check without adding a dependency to the site:

```sh
npm install --prefix /tmp/anna-booking-db-check --no-audit --no-fund @electric-sql/pglite
BOOKING_PGLITE_DIR=/tmp/anna-booking-db-check/node_modules/@electric-sql/pglite npm run test:booking:database
```

The migration must still be applied to the new Supabase project, and real Auth/email flows plus simultaneous requests across devices need integration testing there. Browser QA was unavailable in the implementation session. Before launch, test two customers competing for the last place, separate-account isolation, admin access, activation/expiry, cancellations and refresh across devices. Auth password recovery, booking email notifications, customer rescheduling and payment integration are not implemented yet. No hosted Supabase project or production deployment was created by this change.

## Customer profile and calendar

Signed-in customers see their active packages together, including group and personal packages, with completed sessions, sessions left, booked dates and credits still needing dates. Completed means a confirmed session whose end time has passed; attendance is not separately recorded. Late cancellation credits are not counted as completed sessions. The calendar shows all formats together: orange for the customer's bookings (including pending), green for open capacity and red for closed/full/past times. Choosing a green slot uses a matching active package; save or remove unsaved dates before switching packages.

Apply `supabase/migrations/202612010001_customer_calendar_history.sql` in the Supabase SQL editor after the earlier migrations. This lets customers retrieve historical slot times only for their own bookings so completed counts are accurate. Anonymous availability stays limited to recent/future slots. The frontend build alone does not apply this database update.

Signed-in navigation contains Profile, Book new package and Sign out. Profile is the default destination after sign-in and when opening the homepage with a saved session. Book new package opens the package chooser directly. Signing out clears the local session and returns to the public homepage.

Customer routes are `/profile` (sign-in and customer profile) and `/booking` (package selection and booking dates). Old `/bookings.html` links redirect to the appropriate clean route. Vite serves both routes directly; the production build also emits `profile/index.html` and `booking/index.html` for static hosting. The current Vite base is `/`; host this build at the domain root.

## Package activation requests with preferred dates

On `/booking`, package cards select a draft; only the activation request button submits it. Customers may include preferred dates or leave them all for later. Requests remain pending and do not hold calendar places or deduct credits. Pending requests can be updated by selecting the same package again. The new-package page shows the request summary instead of My bookings; bookings remain on `/profile`.

Apply `supabase/migrations/202612010002_package_date_requests.sql` after earlier migrations. It adds preferred dates, authenticated request validation, and an admin approval operation. Admin package requests list these dates; “Activate & confirm dates” activates and creates confirmed bookings in one transaction, rechecking capacity and package validity. If any date fails, the request stays pending and no bookings or credits change. Requests without dates activate normally. No payment is processed.

## Customer navigation

The signed-in navigation is My calendar (`/profile`), Book a new package (`/booking`), My bookings (`/my-bookings`), and Sign out. The current page is highlighted. Sign-in and the signed-in homepage default to My calendar. Active packages appear above the calendar with red completed counts, orange booked counts and green credits still to book. Customers without an active package have a link to request one. The profile calendar displays only own bookings and open future slots; booking management and cancellations are on My bookings. All three routes have static build entry points.

For separate activation and confirmation in the slot modal, apply `supabase/migrations/202612030001_separate_package_activation.sql`. “Activate package” activates credits and creates pending reservations for the requested dates atomically; “Confirm date” confirms one reservation without charging another credit. The Packages tab retains its combined approval action.

The slot modal offers Add customer until six customer records for Group or two for Personal / Duo. Apply `supabase/migrations/202612030002_admin_customer_limits.sql` to enforce these admin limits on the server. Pending and confirmed bookings count; cancelled bookings free a place. Public personal bookings still reserve a private appointment and do not let a second customer join without Anna adding them.

When creating an In-Person Duo booking on an empty slot, the form offers a second customer selector. Choose registered/saved customers or enter two separate names. You may leave the second person for later. Apply `supabase/migrations/202612030003_duo_customer_pair.sql` after the admin customer-limit migration to save a pair atomically with one package credit. A failed second participant rolls back the entire pair.

## Customer calendar and date changes

My packages includes both pending requests and active packages. Pending preferred dates count as booked/requested (orange), and the remaining unassigned sessions are green. The customer calendar includes the full weekly timetable: gray for closed/past/unpublished slots, red for full slots, orange for the customer's dates, and green for available slots. Orange dates open change/cancel controls. Pending package proposals can be updated before activation.

Apply `supabase/migrations/202612030004_customer_rescheduling.sql` to enable live customer date changes for active packages. Ownership, capacity, format, validity and the 24-hour cutoff for confirmed bookings are checked server-side. Moving uses the same allocated credit and sends the new date back for Anna's confirmation. Manual bookings without a customer package must be changed by Anna.

Apply `supabase/migrations/202612030005_customer_cancellation_policy.sql` to enforce the 24-hour cancellation/rescheduling policy for all customer bookings, pending or confirmed. Customer cancellation buttons disable inside the cutoff; the database independently rejects late attempts without changing credits or bookings. Admin cancellations remain available and may return credits. Pending package date proposals are not reservations and may still be removed before activation. The full policy appears on customer calendar, booking and My bookings pages.

## Guest package requests

Signed-out `/profile` offers package/date selection before signing in. Request activation requires a name and email. Submission saves the request and date holds, then sends a secure account setup link through Supabase Auth. See Guest account setup and email links below for the migration and live configuration. Anna reviews the request independently; sending the email does not activate the package.

Apply `supabase/migrations/202612030006_guest_package_requests.sql`. Anonymous submission validates the contact details, package, format, dates and capacity. Contact details are admin-only; anonymous users cannot list requests or retrieve another visitor’s request. A submission token prevents duplicate requests on retry. Local preview saves requests in this browser only and excludes them from the customer snapshot.

Apply `supabase/migrations/202612030007_guest_package_activation.sql` to activate guest package requests and confirm their dates independently. Activation creates a guest customer record and pending bookings atomically, with separate guest package credits. Confirmation does not deduct another credit; cancelling/deleting an active guest booking returns its credit once. Guest packages and actions are visible in Packages and Customers. This migration handles package activation only; the account setup flow described below handles account creation and email.

Admin counts remain until the corresponding work is completed: packages until activation, sessions until confirmation (or cancellation), and customers until explicitly accepted. Viewing a page or slot does not clear counts. Calendar cards use faded red, blue and purple; navigation shows red package and purple customer badges. Apply `supabase/migrations/202612040001_customer_acceptance.sql` for durable, shared customer acceptance and use Accept customer in Customers. Acceptance does not activate packages or confirm dates.

Packages mixes account and guest requests in one newest-first list. Customers is newest-first by account creation/customer addition; unknown dates sort last. Admin views show package requested, account created/customer added, session date and session requested timestamps in Europe/Zurich. Apply `supabase/migrations/202612040002_admin_request_dates.sql` to recover profile creation timestamps from Auth and track preferred-session requests going forward. Existing preferred dates without a recorded request timestamp show Not recorded; the migration does not invent historical request times.

Customers offers Pending beside Accept customer and Delete customer, with smaller green/red action buttons. Delete requires confirmation and removes the directory entry (archives it), preserving reservations, package history and login access. Apply `supabase/migrations/202612040003_customer_directory_removal.sql`. Only admins can remove directory entries, and admin accounts are protected.

Apply `supabase/migrations/202612040004_release_removed_customer_slots.sql` to free upcoming places when removing a customer. It cancels future pending/confirmed reservations with admin refunds, dismisses pending date proposals, and keeps package/contact history on Packages. Past bookings and other participants are untouched. The migration also releases future bookings belonging to customers already removed before this change.

Apply `supabase/migrations/202612040005_remove_customer_login.sql` so Delete customer also deletes their Supabase Auth account. It replaces the cascading profile/auth relationship with a nullable auth link, preserving historical profile IDs, packages and bookings. It also deletes login accounts for customers already archived, protects admin accounts and rejects removed users' stale JWTs through private-data policies and customer RPC guards. The customer page verifies the Auth user while refreshing and clears an invalid session. Signup with the same email later creates a new account; historical records remain attached to the removed identity.

Apply `supabase/migrations/202612040006_pending_date_holds.sql` so submitted account and guest date requests hold capacity before activation. Personal requests block that appointment for other customers; Group requests hold one of six places. Database triggers serialize submissions and cover booking writes, so competing requests cannot take the same remaining place. Activation replaces holds with pending bookings without double-counting. Removing dates, cancelling requests or deleting customers releases holds. Anonymous calendars expose only occupancy counts. Existing conflicting requests are preserved for Anna to resolve and their slots stay unavailable; draft selections remain unreserved until submitted.


### Guest account setup and email links

Apply `supabase/migrations/202612100001_guest_account_setup.sql` after the existing migrations. Guest activation requires full name and email. The request and date holds are saved first; Supabase Auth then creates an account (or uses the existing account for that email) and sends a secure email link. The link opens `/profile?setup=password`, verifies the email session, and lets the customer set a password before signing in. Opening a link never activates a package: Anna still activates packages and confirms sessions separately.

On verified sign-in, `claim_guest_packages()` transfers guest packages and sessions for the verified Auth email into that customer's profile. It preserves package IDs, original request dates, remaining credits, pending/confirmed sessions and slot occupancy. This also handles Anna activating the guest package before the customer opens the email. Archived/deleted guest requests are excluded. Local preview still saves browser-only guest requests and does not create accounts or send email.

Required Supabase dashboard configuration:

- Auth → URL Configuration: set the production Site URL and allow the exact production redirect `https://YOUR-DOMAIN/profile?setup=password` (and your localhost equivalent for testing).
- Auth → Email: enable email signups and configure custom SMTP for delivery to real customers. Supabase's default sender only permits project team email addresses. This flow uses the Confirm signup/Magic Link templates; keep `{{ .ConfirmationURL }}` as the link target so verification redirects with the session in the URL fragment. Suggested link label: **Set your password**.
- Keep email rate limits enabled. If email delivery fails, the form explicitly says the package request was already saved. Retrying unchanged details reuses the submission token and does not create another package request. The password page also offers a new email link for expired links.

No service-role key is needed in the browser. The database migration and SMTP/redirect settings must be applied to the live Supabase project before this flow works end to end; local builds cannot verify delivery to a customer's inbox.

Apply `supabase/migrations/202612100002_activate_with_outdated_dates.sql` if package activation reports “Choose an open future slot.” Activation now skips past, closed or mismatched requested dates, keeps their credits unused, and reserves valid future requested dates pending confirmation. Original proposed dates remain in request history. This covers account and guest packages; normal booking validation stays in place.

Apply `supabase/migrations/202612100003_reject_package.sql` to enable **Reject package** for pending account and guest requests. Confirmation keeps the request and its dates in history with a red Rejected chip, moves it to Inactive, releases its calendar holds and removes its package/session request counts. The customer account and other packages remain unchanged. Active packages cannot be rejected; repeat rejection is idempotent.

Apply `supabase/migrations/202612100004_add_manual_customer.sql` to enable **Add customer** in Customers. Full name is required and email optional. Anna-added customers are accepted immediately; no login account or email is created. **Book a session** opens Calendar: choose a slot and click Add customer to open the booking editor with that customer selected. Existing capacity checks apply.

Apply `supabase/migrations/202612100005_booking_directory_customers.sql` for booking customers directly from the shared Customers directory. Both booking selectors use Registered account, Manually added account and Guest mode account. Pending guest requests resolve to one reusable guest customer without activating the package; later activation reuses that identity. Archived customers are omitted.

Apply `supabase/migrations/202612120001_delete_package.sql` to enable **Delete package**. It permanently removes the selected account/guest package, linked bookings and date holds. The confirmation states this explicitly. Customer details, login accounts, other packages, unrelated manual bookings and calendar availability are retained. Guest origin is stored so removing a guest package does not relabel its retained customer as manually added.

Apply `supabase/migrations/202612120002_customer_notifications_seen.sql` for informational customer details. Approve packages and confirm dates in Packages/Calendar. Customers shows New only for an unseen customer, not for pending packages or sessions. Opening Customers acknowledges the directory entries and clears the customer badge without approving packages or sessions. Repeat requests from a known viewed email do not create another new-customer notification. Existing `accepted_at` storage is reused internally as the viewed marker; no acceptance action is shown.

Apply `supabase/migrations/202612120003_admin_guest_package_booking.sql` for selecting guest package credits in the admin booking form. Saved customers do not show duplicate name/email inputs. Use package lists active, valid packages belonging to the selected customer that match the slot type; selecting a package fixes its training format. New admin bookings are confirmed automatically. Editing preserves the existing status and refunds/reallocates credits atomically. Manual bookings without a package remain possible.


Apply `supabase/migrations/202612160001_session_times.sql` for admin session start/end times. Calendar booking forms use Switzerland local time and new bookings remain confirmed. Session boxes align by time and scale with duration; longer sessions trim neighbouring free slots and shorter sessions restore released availability. Resizing and booking/credit changes save atomically. Other booked/requested slots, blocked time and published group slots cannot be consumed by an individual session. The same slot ID is retained, so changing a shared Group/Duo slot updates that session for all of its participants; the form explains this. Calendar availability edits preserve custom durations. Times must be in the future, on one local day, and at least 15 minutes apart. No live data is changed by the test suite.

Apply `supabase/migrations/202612160002_restore_cancelled_session_times.sql` before further time edits to remember the original layout. Cancelling the last booking in a resized session restores its original slot and affected neighbouring boxes. Repeated edits retain the first layout. If another booking/request now uses a released fragment, restoration waits until that time is free. Cancelled booking history remains. Earlier time edits made before this migration did not record their original layout and cannot be restored exactly from that missing history.


### Email Anna for new package requests

New signed-in and guest package requests queue one private notification. During testing it goes to **mariavkourouni@gmail.com**. Set the server-side `PACKAGE_EMAIL_TO` secret to **a.rafailidou@yahoo.com** when testing is complete; it defaults to the test address while unset. The plain-text email contains the customer name/email, package format/session count and a link to Packages. Updates to dates, activation, confirmation, guest-to-account transfer and repeated submissions of the same request do not queue extra messages. Only requests submitted after installing the migration are notified; historical test requests are not backfilled. Email errors do not prevent a customer from saving a request.

Live setup (requires project-owner access):

1. Apply `supabase/migrations/202612160003_package_request_email.sql` in the Supabase SQL Editor.
2. Create a Resend API key and verify a domain you own. Use an address on that domain for the sender; Anna's Yahoo address is the recipient, not the sender. Keep the key server-side.
3. Deploy the `supabase/functions/package-request-email` Edge Function. Its configuration in `supabase/config.toml` disables gateway JWT verification because the function validates its own private job secret. Configure `RESEND_API_KEY`, `PACKAGE_EMAIL_FROM`, `PACKAGE_EMAIL_TO`, `PACKAGE_SITE_URL` and a random `PACKAGE_EMAIL_JOB_SECRET` of at least 32 characters as **Edge Function secrets**, following the adjacent `.env.example`. The hosted function already receives `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Never add these secrets to a `VITE_` variable or commit real values.
4. In `supabase/setup/package_request_email_schedule.sql`, replace the project URL and job-secret placeholders, then run it in the SQL Editor. It stores the credential in Vault and schedules a worker every minute. A request will normally be emailed within about a minute.
5. Make one new package request and check the configured recipient’s inbox. In the SQL Editor, `select request_id,state,attempts,sent_at,last_error from public.package_request_emails order by created_at desc;` shows delivery processing. `sent` means Resend accepted the message; check Resend delivery logs if it does not reach the inbox. Do not expose this private queue to the website.

The worker leases batches so concurrent runs cannot claim the same message. Each provider send uses a stable idempotency key and immutable payload. Failed sends retry with backoff, up to six attempts and within 23 hours of the first attempt. After that, review provider logs before any manual retry, because the provider's idempotency key expires after 24 hours. Requests remain saved even if delivery fails. To pause sending, run `select cron.unschedule('package-request-email');` in the SQL Editor.

This repository includes the implementation and setup scripts; live mail is **not enabled** until the migration, function secrets, deployment and schedule are configured. Local preview does not send emails.

When switching `PACKAGE_EMAIL_TO` after testing, let in-flight sends finish first. Already-sent test notifications remain sent and are not resent to Anna.
