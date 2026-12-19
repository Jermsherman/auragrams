# Free, Pro and Studio plans

## Goal
Artists can stay on Free, or upgrade to Pro or Studio and pay monthly or yearly. Limits are enforced on the server, so they cannot be bypassed from the browser.

## The three plans

| | Free | Pro | Studio |
|---|---|---|---|
| Price | $0 | $9 / month or $79 / year | $24 / month or $199 / year |
| Saved Auras | 3 | Unlimited | Unlimited |
| AuraLinks | 1 | 3 | Unlimited |
| "Made with Auragram" badge on AuraLink | Always shown | Can be turned off | Can be turned off |
| Insights history | Last 7 days | Last 90 days | All time |
| Assistant messages | 10 per day | 100 per day | 500 per day |
| Artist identities | 1 | 3 | Unlimited |
| New promote and back-office tools | - | As they launch | First access, plus Studio-only tools |

Everything else stays free for everyone: guest preview, creating and sharing an Aura, all AuraLink themes, Discover, follows, reactions and comments.

Only features that exist today are sold. Video export, fan capture, release planner and similar tools are shown on the pricing page as "coming soon" and are not promised with a date.

Yearly prices are the ones proposed earlier ($79 and $199, roughly four months free). Approving this plan confirms them; they can be changed later.

## What you will see

- A new Pricing page with the three plans, a monthly/yearly switch and a short comparison, linked from the top menu, the For Artists page and the guide.
- A Billing page under your account: current plan, renewal date, upgrade, switch monthly/yearly, cancel, and update payment method.
- A plan badge in the account menu, and a usage line on the home screen ("2 of 3 Auras", "6 of 10 messages today").
- When someone reaches a limit, a friendly upgrade prompt appears where they hit it (saving a 4th Aura, creating a 2nd AuraLink, sending an 11th message, opening older insights) rather than an error.
- A switch in the AuraLink builder to hide the "Made with Auragram" badge, available on Pro and Studio.

## Rules that protect existing artists

- Nothing is deleted or hidden when a limit applies. No account is over the Free limits today (the largest account has 1 Aura and there are 2 AuraLinks in total), so nobody loses anything at launch.
- If a paid plan ends, everything already made stays visible and playable; only creating more is paused, and the badge returns.
- Guests still get one preview Aura without an account.
- A cancelled plan stays active until the end of the period already paid for.

## Payments

- Payments run through Paddle, which the earlier check recommended for Auragram. Paddle is the seller of record: it handles checkout, sales tax, receipts, refunds and billing questions worldwide for 5% + 50 cents per sale.
- Approving this plan is the go-ahead to turn Paddle on. A short form will ask for your business details.
- A test environment is created immediately, so the whole flow can be tried without real money. Taking real payments needs Paddle's verification of the business, which you complete afterwards.

## Build order

1. Turn on Paddle (form) and create the two paid products, each with a monthly and a yearly price.
2. Add storage for each account's plan and for daily assistant usage.
3. Checkout, and the handler that keeps each account's plan in sync when a payment, renewal, change or cancellation happens.
4. Server-side limits for Auras, AuraLinks, artist identities, insights range, badge removal and assistant messages.
5. Pricing page, Billing page, plan badge, usage line and upgrade prompts.
6. Tests for each limit and each plan, then a full test purchase, upgrade, yearly switch and cancellation in the test environment.
7. Update the guide, the assistant's knowledge of plans, and the roadmap.

## Technical details

- New tables: `subscriptions` (one row per profile: plan, interval, status, current period end, cancel-at-period-end, provider ids, environment) readable by its owner only and written only by the server; `assistant_usage` (profile, day, count) with an atomic increment function. No changes to existing tables except a nullable `hide_badge` column on `auralinks`.
- Plan definitions and limits live in one shared module (`src/lib/plans.ts`) used by both UI and server; the effective plan is resolved on the server from `subscriptions` (active or trialing, or cancelled but before period end), defaulting to Free.
- Enforcement: database triggers on insert for `auras`, `auralinks` and `artist_profiles` that count existing rows against the owner's plan limit; a trigger that rejects `hide_badge = true` on Free; insights range clamped in the server query; assistant count checked and incremented inside `askAuragram` before the model call.
- Public AuraLink rendering reads the owner's badge entitlement through a narrow security-definer function, so no subscription data is exposed publicly.
- Paddle webhook under `src/routes/api/public/`, signature-verified, idempotent by event id; checkout and customer portal opened through authenticated server functions. Exact wiring follows the Paddle knowledge delivered after enabling.
- Test and live are separated by environment so preview uses test prices and the published site uses live ones once verified.
- Vitest unit tests for plan resolution and limits; SQL checks for each trigger with a test account.

## Optional ideas (not in this build)

- 7-day free trial of Pro.
- Launch discount code for invite-only artists.
- Team seats on Studio.
