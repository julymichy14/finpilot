---
version: 1
slug: "src-features-dashboard-overviewpage-tsx"
primary_target: "src/features/dashboard/OverviewPage.tsx"
related_targets: ["src/components/layout/AppShell.tsx","src/index.css"]
---

# FinPilot app shell and Overview

Scope: every signed-in screen (shell, Overview, Accounts, Transactions, Recurring, Settings) plus login and onboarding. Visitor mode: Operate.

Audience and job: one student in Germany checking, in seconds, what is coming and what is genuinely free, then recording transactions; longer planning sessions on the Mac. Seeing the spendable number alone tempts spending, so it is never shown without what is coming.

Constraints: all features, flows and accounting rules unchanged; desktop sidebar and mobile bottom bar with centre add button stay; EN/ES; light and dark.

## Direction contract

THESIS: Money as a departure board. Bills leave, income arrives, ranked by date; what you can spend is what is left on the platform after the departures. Refuses the KPI-card dashboard with a hero balance.

OWN-WORLD: Abfahrt grammar (German rail timetables) in the boarding-pass palette: warm off-white ground #f3f3ef, ink #131518 for the rail and board headers, stone #d9dad4 rules, signal orange #ff5a1f only for changes, alerts and the active place; green #1f7a4a for arrivals. Barlow Condensed for times, figures and board headers; Barlow for text. Square corners, hairline rules, no shadows on cards.

STORY: The visitor sees what leaves and arrives next, then how much is free until the next arrival, then records or marks items paid.

FIRST VIEWPORT: Ink rail left (desktop). Main: header row with date and Record transaction. Left two thirds: the Leaving board (date column in large condensed figures, item, account, amount, balance after) with the card payment row lit orange when due before income. Right third: the Platform panel (free until next income, then the arithmetic lines), below it the Arriving board. Accounts strip at the bottom. Phone: platform panel first, then boards stacked.

FORM: Abfahrt (pick, position 1 of the grounded list) with palette from challenger vernacular-ephemera-boarding-pass-and-gate-board; seed:5d43b58c48586955. User choice in words: "I like these colors but prefer the abfahrt design".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
