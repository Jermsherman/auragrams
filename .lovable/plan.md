# Auragram: from Aura maker to the artist's operating suite

## The message, translated

**Positioning line:** "Auragram handles the parts of music you don't want to do, so you can keep making music."

**Product promise:** one place to upload a song, promote it, and run the admin behind it.

**Opening feeling:** like opening ChatGPT. One calm screen, one input, and the sense that anything can start from here: "Drop a song or tell Auragram what you need."

## Where the app stands today (checked in the project)

What works now, Beta v1.0:
- Upload a song and get a living Aura; guests can try one before signing up.
- My Auras, Draft / Unlisted / Public publishing, private audio with protected playback.
- AuraLink: a customizable public music page with streaming links.
- Public artist profiles, Discover, follows, reactions, comments.
- 30-day insights (views, plays, link clicks, shares) and an installable phone experience.

What is missing for the new vision:
- No payments, plans or paid features exist anywhere in the app.
- No way to collect fans (email or phone), no pre-saves, no release countdowns.
- No assistant or command-style home; the home page is still a marketing page built around one action.
- No promotion tools: story/video export is switched off, no captions, no content calendar, no press kit.
- No back-office tools: no release checklist, splits, credits, metadata or royalty tracking.
- Stored audio is a compressed mono preview, so Auragram cannot yet act as a file vault or deliver masters.
- No custom domains for AuraLinks.

Honest summary: Auragram has a distinctive front door (the Aura) and a solid public page, but today it replaces one tool (link-in-bio), not a stack.

## What artists pay today

Prices read from the companies' own pages or recent pricing reviews this session:

| Job | Typical tool | Price |
| --- | --- | --- |
| Share unreleased music | untitled | $7.99/mo or $49.99/yr |
| Link-in-bio, store, email | Beacons | $10, $30 or $100/mo |
| Smart links and pre-saves | Feature.fm | $8, $19 or $39/mo |
| Marketing, ads, fan messaging | SymphonyOS | $49 or $100/mo per artist |
| Distribution | DistroKid | from $24.99/yr |
| Analytics | Chartmetric | $9.99/mo |
| Social scheduling | Later | $18.75/mo |
| Artist website / press kit | Bandzoogle | $11/mo |
| Fan texting | Community | $199/mo |

Sources: untitled.stream/pricing, beacons.ai/i/pricing, symphonyos.co/pricing, feature.fm/pricing, dynamoi.com music marketing tools guide, musicprfirm.com tools list.

Combined cost of these verified tools:
- Lean stack (entry tiers, no ad platform, no texting): about $80/mo, roughly $950/yr.
- Serious stack (Feature.fm Pro, Beacons Creator Plus, SymphonyOS Pro, plus the rest): about $170/mo, roughly $2,000/yr.
- Not included because I did not verify their prices: design tools, paid email tools, split/royalty tools, mastering. They push the real total higher; verifying them is the first step of Phase 0.

## Proposed pricing (to confirm with you)

| Plan | Monthly | Yearly | For |
| --- | --- | --- | --- |
| Free | $0 | $0 | 3 saved Auras, one AuraLink with Auragram branding, 30-day insights, limited assistant use |
| Pro | $12 | $99 | Unlimited Auras, fan capture and export, pre-saves and countdowns, video/story export, custom domain, no branding, full insights |
| Studio | $29 | $249 | Everything in Pro plus fan email sends, release planner, splits and credits, press kit, higher assistant limits, multiple artist identities |

Why these numbers:
- Pro at $99/yr is about a tenth of the lean stack and sits just above Beacons Creator, with music-specific value Beacons lacks.
- Studio at $29/mo undercuts SymphonyOS Pro ($49) and Feature.fm Pro ($39) while covering both jobs.
- Yearly is priced at roughly 8 months to pull cash forward and cut churn.
- Later add-ons with real costs passed through plus margin: extra email/text volume, assistant credit packs. No fee on the artist's sales at launch; revisit once selling exists.

Profit logic: Aura generation runs in the visitor's browser, so free users cost little. The costly parts (assistant use, stored masters, email sends, video rendering) are exactly what sits behind paid plans or usage limits.

## Why artists stay instead of leaving for a competitor

1. The Aura is the hook nobody else has; every shared AuraLink advertises Auragram.
2. Owned audience: fans collected on Auragram live on Auragram (with free export, so trust stays high).
3. Catalog gravity: every song, its Aura, its links, its stats and its release history in one place.
4. Weekly habit: a Monday summary of what moved and one suggested next step.
5. Network: Discover and follows give listeners a reason to return, which competitors' link pages do not.

Positioning against the named competitors: untitled is for unfinished music, Beacons is for general creators, SymphonyOS is priced for teams and rosters. Auragram is for the solo artist or producer and starts from the song.

## Re-evaluated phases

**Phase 0 — Decide and verify (no building)**
- Verify the unverified tool prices; confirm plan names, prices and free limits.
- Run the payment-provider check and pick the provider.
- Save pricing and positioning to project memory.

**Phase 1 — The new front door**
- Signed-in home becomes a single prompt screen: drop a song or type a request, with suggested actions ("Make an Aura", "Plan my release", "Write captions for my new single", "Show how last week went").
- The assistant can only do things Auragram really supports at that point; everything else is clearly marked "coming soon".
- Home, For Artists and FAQ copy rewritten around the new positioning line.

**Phase 2 — Get paid**
- Plans, checkout, a billing page, and plan limits enforced on the server.
- First paid features that are cheap to deliver: unlimited Auras, remove branding, full insights history.

**Phase 3 — Promote**
- Fan capture on AuraLink with consent, a fan list and export.
- Release mode: countdown and pre-release page that flips to "Listen now".
- Vertical video/story export of the Aura; caption and post-idea writer; simple content calendar.
- One-page press kit generated from the artist's profile and Auras.

**Phase 4 — Run the back office**
- Release planner with checklist and reminders.
- Song file vault: original files, artwork, lyrics, credits, metadata in one place.
- Split sheets and collaborator credits with shareable confirmation.
- Fan email sends (Studio).

**Phase 5 — Expand**
- Custom domains for AuraLinks.
- Phone app.
- Distribution to streaming services through a partner. This cannot be built in-house quickly; until a partner exists, Auragram should not claim to replace a distributor.
- Team seats for managers and small labels.

Order rationale: the front door sells the vision, payments start revenue early, promotion tools justify Pro, back-office tools justify Studio.

## Technical details

- Payments: built-in Lovable Payments; run the provider recommendation first, then create Free/Pro/Studio products with monthly and yearly prices. Add a subscriptions table updated by payment notifications; enforce limits in server functions and access rules, never only in the browser.
- Assistant: Lovable AI Gateway with tool-calling limited to existing server functions; per-plan usage counters stored per user per month.
- Fan capture: new fans table (artist, email, consent time, source page), owner-only read, insert through a validated public endpoint; CSV export.
- Release mode: release date and pre-release links on the Aura or AuraLink; no change to Draft/Unlisted/Public rules.
- Video export: render the Aurascope canvas in the browser to a 9:16 clip; re-enable the hidden story export behind the plan check.
- File vault: separate private storage area for originals, distinct from the mono playback previews; counted against plan storage.
- Scheduled work (weekly summary, reminders, email sends): App Workflows.
- Existing data, routes, publishing states and secure playback remain unchanged.

## Risks and open points

- Scope: this is five products. Each phase should ship and be used before the next starts.
- "Automate" must stay honest: approvals before anything is sent to fans or posted.
- Email and text sending have real per-message costs and consent rules; text messaging is deferred.
- Prices above are a proposal; competitor prices change and should be rechecked before launch.

## Optional ideas

- Founding-member yearly price for the invite-only group.
- Referral credit: a free month for each artist who joins from your AuraLink.
- Listener "early supporter" badges on new Auras.
