---
name: FinPilot
description: Personal money as a departure board. Bills leave, income arrives, and what is left on the platform is what you can spend.
colors:
  platform-paper: "#f3f3ef"
  timetable-ink: "#131518"
  ticket-white: "#ffffff"
  stone-rule: "#d9dad4"
  ballast-grey: "#c4c5be"
  concourse-grey: "#e8e8e2"
  worn-ink: "#585b54"
  signal-orange: "#ff5a1f"
  signal-ink: "#b23c0c"
  signal-wash: "#fff0e8"
  arrival-green: "#1f7a4a"
  stop-red: "#c0262d"
  rail-accent: "#24272b"
  rail-text: "#c9cac3"
  night-ground: "#0f1113"
  night-card: "#191c20"
  night-ink: "#ecece6"
  night-board-head: "#2b2f35"
  night-signal: "#ff6a33"
  night-arrival: "#5cc48c"
typography:
  display:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "3rem"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "\"tnum\", \"lnum\""
  headline:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "2rem"
    fontWeight: 600
    lineHeight: 1
  title:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "0.025em"
  figure:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.01em"
    fontFeature: "\"tnum\", \"lnum\""
  body:
    fontFamily: "Barlow, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.12em"
  headline-compact:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "28px"
    fontWeight: 600
    lineHeight: 1
  label-sm:
    fontFamily: "Barlow Condensed, Barlow, ui-sans-serif, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.04em"
rounded:
  none: "0px"
  hair: "1px"
  tag: "2px"
  plate: "3px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "40px"
components:
  button-primary:
    backgroundColor: "{colors.timetable-ink}"
    textColor: "{colors.platform-paper}"
    typography: "{typography.body}"
    rounded: "{rounded.plate}"
    padding: "8px 16px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.platform-paper}"
    textColor: "{colors.timetable-ink}"
    rounded: "{rounded.hair}"
    padding: "0 12px"
    height: "32px"
  button-outline-hover:
    backgroundColor: "{colors.concourse-grey}"
  button-quick-add:
    backgroundColor: "{colors.signal-orange}"
    textColor: "{colors.timetable-ink}"
    rounded: "{rounded.plate}"
    size: "48px"
  badge:
    backgroundColor: "{colors.timetable-ink}"
    textColor: "{colors.platform-paper}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    padding: "2px 6px"
  board-head-lead:
    backgroundColor: "{colors.timetable-ink}"
    textColor: "{colors.platform-paper}"
    typography: "{typography.title}"
    padding: "10px 16px"
    height: "56px"
  board-head:
    backgroundColor: "{colors.timetable-ink}"
    textColor: "{colors.platform-paper}"
    padding: "8px 16px"
    height: "44px"
  board-row:
    backgroundColor: "{colors.ticket-white}"
    textColor: "{colors.timetable-ink}"
    padding: "8px 16px"
    height: "64px"
  board-row-lit:
    backgroundColor: "{colors.signal-wash}"
    textColor: "{colors.signal-ink}"
  input:
    backgroundColor: "{colors.platform-paper}"
    textColor: "{colors.timetable-ink}"
    rounded: "{rounded.hair}"
    padding: "4px 12px"
    height: "36px"
  nav-rail:
    backgroundColor: "{colors.timetable-ink}"
    textColor: "{colors.rail-text}"
    width: "240px"
  nav-item-active:
    backgroundColor: "{colors.rail-accent}"
    textColor: "{colors.ticket-white}"
    rounded: "{rounded.plate}"
    height: "40px"
---

# Design System: FinPilot

## Overview

**Creative North Star: "The Abfahrt Board"**

FinPilot reads like a German rail departure board printed in boarding-pass colours. Money is timetabled: departures (bills, card statements) are listed by date in big condensed figures, arrivals (income) sit on their own board, and the amount you can spend is what is left on the platform once the departures have gone. The screen is a set of boards on a warm off-white concourse, with an ink rail down the left.

The world is dense, ruled and calm. Hairline stone rules separate rows; ink heads cap the boards; nothing floats. Colour is almost absent: ink on paper, with green for arrivals and a single signal orange that only ever means "this changed, act on it, or you are here". Motion is one gesture, a lit row flipping into place like a split-flap panel.

Rejected: the KPI-card dashboard with a hero balance. The spendable number never stands alone; it always arrives at the bottom of its own arithmetic.

**Key Characteristics:**
- Ink-capped boards with hairline-ruled rows on a warm paper ground
- Barlow Condensed for every time, figure and board head; Barlow for running text
- Signal orange reserved for change, alerts and the active place
- Expenses in plain ink, arrivals in green, never red for spending
- Near-square corners (3px at most), no shadows on boards
- One signature motion: the board flip

## Colors

A near-monochrome timetable palette (ink, paper, stone) with one signal colour and one arrival colour.

### Primary
- **Timetable Ink** (timetable-ink): the rail, board heads, primary buttons, all body text and every expense amount. It is the board itself.

### Secondary
- **Signal Orange** (signal-orange): changes and alerts only. The lit board row's marker square, the Platform panel title, the rule above the spendable figure, the active-nav square and icon, the mobile quick-add plate, focus outlines, selection and caret. On light grounds it never carries text; text needs Signal Ink.
- **Signal Ink** (signal-ink): orange as legible text on paper and wash: lit row dates and notes, the "Record" verb in not-recorded chips, warning text, negative cash-after.
- **Signal Wash** (signal-wash): the background of a lit row, alert strips, the not-recorded panel and the demo banner.

### Tertiary
- **Arrival Green** (arrival-green): incoming money only (arriving amounts, income totals, chart series 4).

### Neutral
- **Platform Paper** (platform-paper): the page ground and the text colour on ink.
- **Ticket White** (ticket-white): board bodies and cards; the white ticket laid on the paper.
- **Stone Rule** (stone-rule): every hairline: row dividers, board borders.
- **Ballast Grey** (ballast-grey): input strokes, scrollbar thumbs, the 3px rule under the lead board head.
- **Concourse Grey** (concourse-grey): secondary/muted surfaces and button hover.
- **Worn Ink** (worn-ink): secondary text: column headers, accounts, notes, cash-after.
- **Rail Accent / Rail Text** (rail-accent, rail-text): the active nav slab and resting nav text on the ink rail.
- **Stop Red** (stop-red): destructive actions and form errors only.

Dark mode inverts the ground (night-ground, night-card, night-ink), lifts board heads to night-board-head so they still read as caps against the darker ground, and brightens signal and arrival (night-signal, night-arrival) for contrast. The rail stays dark in both themes.

### Named Rules
**The Signal Rule.** Orange means change: an alert, a departure due before the next arrival, or where you are. If nothing has changed and nothing is active, no orange is on screen.

**The Plain Ink Rule.** Spending is the normal state of a departure board. Expense amounts are timetable ink, never red or orange. Orange arrives only when a balance or a due date becomes a problem.

## Typography

**Display Font:** Barlow Condensed (with Barlow, ui-sans-serif)
**Body Font:** Barlow (with ui-sans-serif, system-ui)
**Label Font:** Barlow Condensed, uppercase, tracked

Both self-hosted via @fontsource (Barlow 400/500/600/700, Barlow Condensed 500/600/700).

**Character:** The condensed cut is the board's voice: narrow, upright, tabular, the face of a timetable. Barlow carries names and sentences at a friendlier width.

### Hierarchy
- **Display** (600, 48px, line-height 1, tabular): the Available to spend figure, once per screen.
- **Headline** (600, 28px phone / 32px desktop, line-height 1): the page heading, which on Overview is the long date. Balanced wrap.
- **Title** (600, uppercase, 0.025em): lead board heads at 24px, board heads at 18px, quiet heads at 16px, card titles at 18px.
- **Figure** (600, 20–24px dates, 18–20px amounts, tabular lining, 0.01em): board dates (uppercase "30 NOV") and amounts. Platform lines use it at 16px.
- **Body** (400–500, 15px base; 14px secondary): item names (500), descriptions, platform line labels.
- **Label** (600, 12px, 0.12em, uppercase): table column headers on boards and nav group names on the rail.

### Named Rules
**The Tabular Rule.** Every money figure and date uses tabular, lining numerals so columns align down a board.

**The Condensed Voice Rule.** Times, figures and board heads are condensed; sentences and names are not.

## Layout

Desktop (1024px and up): a 240px ink rail fixed to the full viewport height, then a main column capped at 72rem with 40px side padding and 40px top padding. Overview splits into two independent stacks: a fluid left column (departures, accounts) and a 23rem right column (platform, arrivals, month). Stacks and sections are 24px apart.

Phone (below 1024px): the rail becomes an ink top bar and a fixed ink bottom bar with an orange quick-add plate in the centre; content has 16px gutters (24px from 640px) and 112px bottom padding to clear the bar. The two Overview stacks dissolve and reorder so the Platform panel, carrying the next three departures, comes first.

Board rows sit on a strict column grid: date column 4.25–4.5rem, item fluid, then right-aligned amount columns. Lead rows are at least 64px tall, other rows 52–56px, with 16px horizontal padding. Touch targets are 44px below md, shrinking to 32–36px on desktop.

## Elevation & Depth

Flat. Boards, cards and panels carry no shadow; depth comes from tone: Ticket White boards on Platform Paper, ink heads over white bodies, and the full-ink Platform panel as the one dark object in the main column. Only transient overlays (popovers, menus, sheets, select lists) lift with a soft shadow, because they genuinely sit above the page.

### Named Rules
**The Flat Board Rule.** Anything bolted to the board is flat. If it is not an overlay, it has no shadow.

## Shapes

Near-square. Plates (boards, buttons, nav slabs, the logo and quick-add plate) use a 3px corner; tags use 2px; inputs, small buttons and menus use 1px. Borders are 1px stone hairlines; emphasis is a heavier rule, never a rounder shape: 2px ink under quiet board titles, 3px ballast under the lead board head, 2px signal above the spendable total. Markers are small solid squares (6–8px), never dots.

## Components

### Buttons
Firm and quiet, like station signage.
- **Shape:** squared (3px default, 1px on small and outline sizes).
- **Primary:** ink plate with paper text, 600 weight, 14px; 44px tall on phones, 36px from md.
- **Outline:** paper ground, stone hairline, ink text; hover fills concourse grey. The row verb ("Mark paid", "Pay card", "Record") on every board row from sm up.
- **Hover / Focus / Active:** 150ms colour transition; pressed nudges down 1px; focus-visible is a 3px ring in signal at 50%.
- **Quick add (phone):** 48px signal-orange plate with an ink plus, centred in the bottom bar; scales to 95% on press.

### Chips / Badges
- **Style:** Barlow Condensed 11px, 600, uppercase, tracked, 2px corners, 2px by 6px padding. Ink, concourse-grey and outline variants.
- **Record chips:** in the not-recorded panel, outline buttons on white carrying the Signal Ink verb, the condensed date and the amount.

### Cards / Containers
- **Corner Style:** 3px.
- **Background:** ticket white on paper.
- **Shadow Strategy:** none (see Flat Board Rule).
- **Border:** stone hairline.
- **Internal Padding:** 24px, or 12–16px for compact filter cards.

### Inputs / Fields
- **Style:** ballast-grey 1px stroke, transparent ground, 1px corner, 44px tall on phones and 36px from md; 16px text on phones to prevent zoom.
- **Focus:** stroke turns signal with a 3px signal ring at 50%.
- **Error / Disabled:** stop-red stroke and 12px stop-red message; disabled at 50% opacity. Native selects are styled identically.

### Navigation
- **Rail:** ink, 240px, FinPilot wordmark in Barlow Condensed beside the orange plate logo; groups headed by tracked labels at 60% opacity. Items are 40px slabs, 15px Barlow 500. Active: rail-accent slab, white text, signal icon and a 6px signal square at the right edge. Hover: rail-accent at 70%.
- **Phone:** ink top bar with the mark; ink bottom bar of icon-over-label tabs (11px, 600), active tab in signal, "More" opens an ink bottom sheet.

### Departure Board (signature)
The BoardFrame family in three weights. **Lead:** one per screen, ink head 56px tall with a 24px uppercase title and a 3px ballast rule beneath, column header row in tracked labels, 64px rows. **Board:** ink head 44px with an 18px title. **Quiet:** no cap, a 16px uppercase title over a 2px ink rule, for supporting lists (accounts, month). Head asides are 12px at 75% opacity. Rows carry the date in large condensed figures at left, the name in Barlow 500, notes in 12px worn ink, amounts right-aligned. On phones the whole row is the tap target with a trailing chevron; from sm an outline verb button acts.

**Lit row:** a departure due before the next arrival gets the signal wash, Signal Ink date and note, a 6px signal square, and enters with the board flip (rotateX from -70deg with fade, 360ms, cubic-bezier(0.16, 1, 0.3, 1), origin top).

### Platform Panel (signature)
The one full-ink panel in the main column. Signal-orange uppercase title ("Free until ..."), a 12px note, then the arithmetic as a definition list with + and − operators at 60% opacity and condensed figures, then a 2px signal rule and the Available to spend figure in 48px Display. When the result is negative the figure turns signal.

## Do's and Don'ts

### Do:
- **Do** cap every primary list with an ink board head and rule its rows with stone hairlines.
- **Do** set every date and amount in Barlow Condensed with tabular, lining numerals.
- **Do** keep expenses in timetable ink and incoming money in arrival green.
- **Do** reserve signal orange for alerts, departures due before income, focus and the active place; use Signal Ink when orange must be read as text on paper.
- **Do** show the spendable amount only beneath the arithmetic that produced it.
- **Do** keep corners at 3px or less and markers square.
- **Do** honour reduced motion: the board flip and all transitions collapse to near zero.

### Don't:
- **Don't** build KPI-card dashboards with a hero balance.
- **Don't** colour spending red or orange.
- **Don't** put shadows on boards, cards or panels; only overlays lift.
- **Don't** use pill or circular shapes for markers, tags or plates.
- **Don't** set orange text directly on paper or white; it fails contrast. Use Signal Ink.
