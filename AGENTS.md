
- AI features call the Lovable AI Gateway through `@lovable.dev/ai-gateway` inside server functions (types in `src/generated/ai-gateway`); why: typed model contracts and no keys in the browser.
- Server functions that need the signed-in user use `requireSupabaseAuth` and the caller passes the session token in the `Authorization` header; why: no global auth attacher is registered.
- Plans and limits are defined once in `src/lib/plans.ts` and enforced by database functions/triggers with the same numbers; payments sync into `subscriptions` only through the signed webhook at `src/routes/api/public/payments/webhook.ts`; why: limits must hold even when the browser is bypassed.
- Persisted paid entitlements use live subscriptions and verified paid-through dates; process signed payment events atomically, and start event-keyed notification workflows from that handler. Why: test purchases and unpaid renewals must not grant live access, and retries must not duplicate notices.
