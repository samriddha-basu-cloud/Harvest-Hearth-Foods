# FreshLoop

An interactive web app for the **Harvest Hearth Foods: The Fresh Chain Dilemma** case (Chain Reaction 2026, Round 2, with Blue Yonder).

Every input starts at the case PDF value or a clearly labelled team assumption, and you can change any of them. The whole model recalculates live: payback, NPV, ROI, the wastage bridge, sensitivity, the emissions-intensity bridge and the guardrail checks.

> Harvest Hearth Foods is a fictional company. All case figures are illustrative.

Built by **Team Rangers** (Symbiosis Institute of Operations Management, Nashik): Girish Pandey (Team Leader), Souraj Roy and Samriddha Basu.

## Themes

- **SIOM (case comp)** is the default: white surfaces in Symbiosis Institute of Operations Management red, the SIOM logo in the menu bar and a board-ask banner on the dashboard.
- **Glass (light)**: macOS-style frosted glass with translucent cards, traffic-light window controls, a top menu bar and a dock.
- **Glass (dark)**: the same design on a dark wallpaper.
- **Retro 97**: the original Windows 95 look, with LCD read-outs, a marquee and a Start menu.

Switch themes from the toolbar, the menu bar or the search palette. Your choice is remembered in the browser.

## What's inside

| Tab | What you can do |
| --- | --- |
| Dashboard | LCD-style KPIs, cumulative cash for all three scenarios, guardrail checks (₹18 cr budget, 30-month payback, 97% fill rate, −15% emissions intensity) and quick-tune sliders |
| Market | Market facts with sources (milk output, dairy growth, quick commerce, cold chain), a growth-multiplies-waste calculator, channel mix, category economics, competitive position and a PESTEL scan |
| Case Data | Edit every PDF fact: revenue, wastage, source shares, categories, channels, logistics, emissions, guardrails, pilot evidence |
| Framework | The FRESH framework (Forecast, Returns, Execute, Ship, Human in the loop) with live ₹ value per pillar, time-frame classification of every initiative into H1 quick wins / H2 core build / H3 scale / beyond 24 months, impact-vs-effort grid and the decision loop |
| Assumptions | Scenario levers (Conservative / Base / Optimistic), cash conversion, gain-shares, discount rate, rollout timing with a live Gantt |
| Budget | Add, edit or delete budget lines, run costs and nature; ceiling and tranche check |
| Cash Flow | Run-rate bridge from wastage to cash, monthly benefit vs cost, year-wise and month-wise tables, CSV export |
| Sensitivity | Live tornado, break-even solver, and a lever × delay stress grid |
| Emissions | Tonnage estimate, emission factors, lever-by-lever intensity bridge, volume growth and QC-mix drift |
| Risk Lab | **Goal seek** (e.g. "how low can returns reduction go and still pay back in 30 months?", with one-click apply), a **stage-gate simulator** (what if the month-9 gate fails?), and a **Monte Carlo** model (thousands of correlated runs: probability of meeting the payback guardrail, P10/P50/P90 for payback and NPV, histograms) |
| Wastage & Service | Wastage bridge, the Finance 7.8% vs Operations 5.9% reconciliation, fill-rate trade-off calculator |
| Strategy | Focus-area choices, and editable weighted matrices for the alternatives and the pilot region |
| AI & People | Decision loop, models, decision rights, stakeholder incentives |
| Roadmap & Risk | H1/H2/H3 phases with budgets that update from the Budget tab, gates, risk register, and an **NCR pilot sample-size calculator** (power, design effect for beat clusters, attrition) |
| Judges' Q&A | Round 2 feedback and where each point is answered, likely judge questions with answers that use live numbers, managed-downside table, Returns Guarantee 2.0 rules and dispute clock, AI validation targets, governance and critical dependencies |
| Board Report | A live printable one-pager (save as PDF or copy as text), plus a change log of every input that differs from the PDF, with per-line revert |

Productivity features:

- **Undo / Redo** for every change: `Ctrl/⌘+Z`, `Ctrl+Y` / `⇧⌘Z`.
- **Search palette** (`Ctrl/⌘+K`): jump to any tab, action, theme or one of 100+ inputs. It opens the right tab and highlights the field.
- **Pin a reference** on the Dashboard: compare live edits against a saved version (dashed line plus a delta column).
- **Save / Open** named setups in the browser, a **Share** link that carries all inputs, **Export / Import JSON**, **Summary CSV**, **Print**, and **Reset to PDF** (undoable).
- Shortcuts: `Alt+1` … `Alt+9` switch tabs.

## Accuracy

`src/model.js` reproduces the companion Excel model formula for formula. Run the check:

```bash
npm run verify
```

At default inputs it matches the workbook: Base payback 24.4 months, NPV ₹26.8 cr, Conservative 41.3 months, Optimistic 19.7 months, the nine sensitivity cases, emissions −15.0%.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```

## Deploy on Vercel (free)

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project** → import `samriddha-basu-cloud/Harvest-Hearth-Foods`.
3. Vercel detects **Vite** automatically (build `npm run build`, output `dist`). Click **Deploy**.

No environment variables or server are needed: it is a fully static site.

## Tech

Vite + vanilla JavaScript, Chart.js, self-hosted VT323 and Press Start 2P fonts. Responsive down to phone widths; respects `prefers-reduced-motion`.

## Sources

- Chain Reaction 2026 Round 2 case brief (Harvest Hearth Foods)
- CEA CO₂ Baseline Database for the Indian Power Sector v20: 0.727 tCO₂/MWh (FY2023-24)
- UK DESNZ GHG Conversion Factors 2026: diesel (100% mineral) 2.66 kgCO₂e/L
- Pasternack (1985), *Optimal pricing and return policies for perishable commodities*, Marketing Science 4(2)
- ISO 14083:2023; FSSAI Surplus Food Regulations, 2019

Vendor costs and lever effects are team assumptions, not quotes.
