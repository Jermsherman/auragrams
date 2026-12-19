# Payments completion and purchase notifications

## Goal

Finish the existing Free, Pro and Studio purchase experience without duplicating products, redesigning Auragram, or changing unrelated security findings.

## Confirmed decisions

- Free remains free. Pro costs $9/month or $79/year; Studio costs $24/month or $199/year. Preserve the approved plan limits.
- A successful paid purchase unlocks the plan and shows it on Plan & billing.
- Upgrades and downgrades take effect immediately, with the provider calculating the prorated charge or credit. A credit is not promised as a cash refund.
- A voluntary cancellation stops renewal; paid access remains until the already-paid period ends.
- A failed renewal has **no grace period**: access ends at the already-paid deadline, even while payment retries continue. A subsequently successful payment restores the purchased plan.
- Existing Auras, AuraLinks and artist identities are never deleted or hidden because a plan ends or changes.
- Send an artist welcome email when the paid plan starts, a cancellation email with the access-end date, and owner notifications when someone subscribes or cancels. These supplement the billing-page update; they do not replace it.

## Verified current state

- The payment catalog already contains Pro and Studio with all four matching monthly/yearly prices. No new catalog entries are needed.
- The pricing page opens checkout with the signed-in user ID and a success return to billing.
- The live database's plan resolver does not filter subscription environment and gives past-due subscriptions 14 additional days. Its dependent limit, insights, badge and assistant checks inherit that rule.
- The browser's access helper also includes a 14-day past-due allowance.
- The webhook verifies signatures, but does not check returned database errors. Its canceled branch leaves the prior period end in place. The pricing page can enable checkout before plan usage loads, and the checkout-completed callback has no subscriber.
- The subscriptions table currently has no rows. It contains billing-period timestamps but no separately confirmed paid-through deadline.
- No email sender domain is configured. Artist welcome and cancellation emails require a domain the owner owns and verifies. Owner notifications do not need one: they go to the project owner's Lovable sign-in address, subject to hourly sending limits.

## Implementation order

### 1. Make paid access accurate and separate test from live

- Change the authoritative database checks to count live subscriptions only. Browser-supplied environment values must never grant live entitlements.
- Update all dependent plan checks together: item limits, badge removal, insights access, assistant allowance and usage summaries.
- Remove the 14-day allowance from server and browser rules. Use a confirmed paid-through deadline, not an unpaid renewal's newly advanced billing-period end.
- Record the paid-through deadline from verified completed-payment events. Handle events arriving before the corresponding subscription safely, and never extend access on a failed-payment event.
- Keep active and trial rules consistent; the existing catalog has no trial. A past-due record without a confirmed future paid-through deadline must not grant access.
- Preserve end-of-period cancellation. When cancellation actually takes effect, clamp access to the cancellation timestamp rather than retaining an old future renewal date.
- Keep preview checkout in test mode and its billing status explicitly labeled. Test purchases must never change persisted production permissions, public badge eligibility or paid limits. Use isolated test fixtures for paid-limit verification rather than trusting an environment chosen by the browser.

### 2. Harden checkout and subscription changes

- Show an explicit loading or retry state until the account's current plan is known; do not treat a failed lookup as permission to buy.
- Add an authenticated server checkout preflight that rejects a second active subscription in the same environment and directs the artist to manage the existing one. Prevent repeated checkout starts; check pending checkout attempts as well as active subscriptions.
- Derive purchase attribution from the authenticated account, not a freely supplied account ID.
- Preserve the immediate prorated plan-change flow, with clear confirmation and an accurate pending state while the verified payment update arrives.
- Subscribe to the checkout-completed callback to refresh the billing state, and retain the return-page fallback. Show a recoverable pending state if payment confirmation takes longer than expected.

### 3. Make payment updates reliable

- Check every subscription lookup and write for errors. Return a retryable server failure for persistence errors; continue rejecting invalid signatures and invalid environment values.
- Track verified event IDs to deduplicate retries and process subscription updates atomically so older concurrent events cannot overwrite newer state.
- Keep unknown catalog references and missing purchase attribution from granting access; retain diagnostic state for repair without exposing private account data.
- Send notifications only after the subscription change has been recorded. A notification failure must not undo a purchase or silently lose its delivery task.

### 4. Add the requested emails

- Set up Lovable app emails using the owner's verified sender domain, then add branded welcome and cancellation templates. No promotional content or additional onboarding automation.
- The welcome email names the purchased plan and links to billing. Send it once when that subscription starts, not on renewals or every update.
- Send the cancellation notice when cancellation is scheduled, including the paid access-end date. If cancellation takes effect immediately instead, use the actual access-end time. Deduplicate notices for the same cancellation transition.
- Notify the project owner for a new subscription or cancellation using Lovable owner notifications, including the plan and appropriate date. Do not ask for a separate owner address.
- Keep test emails clearly labeled and avoid automatic test-mode artist sends; use intentional tests so preview purchases do not confuse customers.
- Use event-keyed notification delivery with safe retries. Owner alerts remain subject to Lovable hourly limits. Artist email suppression and required unsubscribe footers must be honored; do not promise delivery to suppressed addresses.
- Do not show wording that promises an email before the sender is ready. Domain verification may remain a launch dependency without blocking the core payment fixes or owner alerts.

### 5. Verify and report

- Add focused tests for no-grace expiry, paid-through boundaries, successful retry restoration, immediate tier changes, scheduled versus effective cancellation, and preservation of existing work.
- Verify in database-backed tests that test subscriptions cannot unlock any live paid entitlement, including by bypassing the interface.
- Test database-error retries, duplicate and out-of-order events, concurrent updates, and checkout loading/duplicate prevention.
- Test welcome/cancellation/owner notification deduplication and recoverable delivery failures. Verify real sends only with intentional test events and report anything blocked by domain verification or sending limits.
- Browser-check pricing and billing for guests, Free artists, active paid artists and expired accounts. Recheck public AuraLink badge behavior without changing its privacy or playback rules.
- Run the project's tests and inspect the latest build diagnostics. Report exact changes, migrations, checks, and any remaining launch dependencies. Do not manage or ignore unrelated security scan findings.

## Technical details

- Preserve the existing product and price IDs in `src/lib/plans.ts` and use the matching catalog entries.
- Use an additive migration for a nullable confirmed paid-through timestamp on subscriptions and a minimal verified-payment-event ledger, including only fields needed for replay protection, processing and notification delivery. Retain existing fields and owner-only subscription reads; event writes are server-only and event payloads are not publicly readable.
- Update `src/lib/plans.ts`, `src/test/plans.test.ts`, `src/hooks/usePlan.ts`, `src/lib/paddle.ts`, `src/lib/payments.functions.ts`, `src/routes/pricing.tsx`, `src/routes/billing.tsx`, and the signed handler at `src/routes/api/public/payments/webhook.ts` as needed.
- Keep database enforcement live-only by default. Do not expose an authenticated RPC that accepts a caller-selected test environment as authority for persisted premium operations.
- Resolve artist contact details server-side from the authenticated account associated with the verified event. Never trust nonexistent customer-email fields in subscription event payloads.
- Artist emails use the managed email setup and scaffold tools, registered templates, and the protected internal send flow. Do not manually create email queue infrastructure or remove send-route authentication.
- For notification work needing durable retries, start event-driven App Workflow runs from verified, recorded payment transitions; do not add polling schedules. Workflow keys and email idempotency keys derive from stable event/transition identifiers. Published event workflows require publishing; preview runs use the latest saved version.
- In build mode, first read the workflow authoring guide and payment transaction-event contracts before implementing the event handler or new workflow. Keep roadmap tasks current then; plan mode changes only this plan and project memory.

## Dependencies and boundaries

- Artist emails wait on sender-domain setup and verification. Owner notifications use the owner's existing Lovable sign-in inbox.
- Live payment readiness and legal-page requirements must be checked before claiming real payments are ready; this plan does not invent legal terms or silently publish the app.
- Test mode will verify checkout and billing without giving real paid access on the shared production database. This is a deliberate security boundary.
- No visual redesign, new artist tools, audio/privacy changes, catalog duplication, or unrelated scan cleanup.