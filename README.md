# 🚀 IPO Alpha Tracker (Beat the Lottery + Listing Pop Engine)

A quantitative **Indian Mainboard IPO Tracker** built in TypeScript that goes beyond superficial Grey Market Premium (GMP) hype to uncover **high-allotment, fundamentally mispriced IPOs** as well as **high-Expected-Value (EV) listing lotteries**—delivering real-time alerts to **Slack** and your **Android phone**.

---

## 💡 The Problem With Standard GMP + Subscription Investing

Most retail investors only look at **GMP > 30%** and **Subscription > 50x**. Because SEBI Retail IPO allotment works as a **1-lot lottery per PAN**:
- An IPO with **80x Retail subscription** gives you only a **1.25% chance of allotment** ($\frac{1}{80}$).
- Even if the listing gain is ₹8,000 on 1 lot, your **Probability-Adjusted Expected Profit per Application** is only $0.0125 \times ₹8,000 = ₹100$.
- Meanwhile, **Under-the-Radar Fundamental Gems**—companies with low P/E ($12\text{x–}22\text{x}$), $>70\%$ Fresh Issue growth capital, strong 3-year Revenue/PAT CAGR, and QIB/Anchor institutional backing—often have only **$0.8\text{x–}4\text{x}$ Retail subscription** (**$25\%\text{–}100\%$ allotment probability!**) because retail herds ignore modest Day-1 GMP.

This tracker solves that by evaluating every IPO across **Two Quantitative Alpha Tracks** + a **Lottery Expected-Value (EV) Calculator**.

---

## 📊 Parameters Evaluated by the Scoring Engine

### Track 1: Fundamental & High-Allotment Gem Score (`0–100`)
Designed to find profitable compounders where your chances of actually getting allotted shares (and making medium/long-term gains) are highest:

| Parameter | Weight | What Smart Investors Look For |
| :--- | :---: | :--- |
| **1. Valuation (`P/E Multiple`)** | **20 pts** | Post-issue P/E $\le 15\text{x}$ (deep value) to $24\text{x}$ (reasonable) leaves rerating upside on the table; $>45\text{x}$ or negative P/E is penalized. |
| **2. Financial Growth & Margins (`3Y Revenue CAGR`, `PAT CAGR`, `PAT Margin`, `ROA`)** | **25 pts** | Consistent 3-year profitability, Revenue CAGR $>15\%$, PAT CAGR $>20\%$, expanding PAT margins (bps), and strong Return on Assets. |
| **3. Issue Structure (`Fresh Issue % vs OFS %`)** | **15 pts** | **Fresh Capital $\ge 75\%$** means funds go into capex, working capital, or debt reduction. Heavy **Offer for Sale (OFS $>75\%$)** warns that early PE/promoters are dumping shares. |
| **4. Smart Money Conviction (`Anchor Book + QIB vs Retail Divergence`)** | **20 pts** | Confirmed Anchor Investor lock-in (`✅`) + QIB institutional subscription outpacing Retail frenzy (`QIB > 1.2x Retail`) signals institutional accumulation. |
| **5. Anti-Lottery Allotment Edge (`Retail Subscription Odds`)** | **10 pts** | Rewards fundamentally strong issues where Retail subscription is $\le 3\text{x–}6\text{x}$ ($16\%\text{–}100\%$ allotment odds), allowing confirmed allocation or multi-lot accumulation. |
| **6. RHP Qualitative Moat vs Risks (`Pros/Cons`)** | **10 pts** | Parses RHP highlights for unexecuted order-book visibility, repeat industrial clients, and balance-sheet risks. |

### Track 2: Listing-Pop Momentum Score (`0–100`)
Designed for popular, high-demand IPOs worth firing a lottery ticket at on Day 2/Day 3:
- **Grey Market Premium (`GMP ₹ & %`)** (**40 pts**)
- **QIB & HNI (`NII`) Subscription Velocity** (**30 pts**) — unmet institutional demand fuels Day-1 morning buying on NSE/BSE
- **Anchor Book & Demand Fire Rating (`🔥 1–5`)** (**15 pts**)
- **Downside Valuation Cushion (`P/E + Fresh Issue`)** (**15 pts**)

### Actionable Conviction Tiers
1. `🚀 BLOCKBUSTER_LOTTERY_AND_HOLD`: High Fundamental Score ($\ge 68$) + High Momentum Score ($\ge 65$). Apply 1 lot at cut-off from every eligible family PAN; hold or trail stop-loss on listing.
2. `💎 HIGH_CONVICTION_GEM`: High Fundamental Score ($\ge 65$) with favorable allotment odds or post-listing rerating upside. Beat the lottery by getting full allocation (or accumulating near issue price on listing morning).
3. `🎰 PURE_LISTING_LOTTERY`: High Momentum Score ($\ge 62$) but expensive P/E or heavy OFS exit. Apply strictly for listing-morning flip (9:45–10:15 AM IST).
4. `👀 WATCHLIST_WAIT_DAY3`: Promising setup—wait for Day 3 (1:30 PM IST) QIB institutional subscription numbers before locking UPI mandate funds.
5. `⛔ AVOID`: Weak fundamentals, high OFS exit, and poor risk/reward.

---

## 🔌 Public Data Sources Used (Zero Paid API Keys Required)

1. **Groww Primary Market Public API & RHP Feed** (`groww.in/v1/api/primaries/v1/ipo/*` & RHP `__NEXT_DATA__`):
   - Live Open, Upcoming, and Closed IPOs, 3-Year Revenue/Profit/Asset financials, Category-wise subscription (`QIB`, `NII`, `RETAIL`, `TOTAL`), Lot size, Price band, and RHP Pros/Cons.
2. **Chittorgarh Cloud Report API** (`webnodejs.chittorgarh.com`):
   - Exact **Fresh Capital (₹ Cr & %)** vs **Offer For Sale (OFS ₹ Cr & %)** breakdown, Lead Managers, and Listing Exchanges.
3. **InvestorGain Live GMP & Valuation Feed** (`investorgain.com/report/live-ipo-gmp/331/`):
   - Live **Grey Market Premium (GMP ₹ and %)**, **P/E Ratio**, **Anchor Investor Confirmation (`✅`)**, and **Demand Fire Rating**.

---

## 📱 How to Get Alerts on Your Android Phone

You have **two ways** to receive rich mobile notifications on your Android phone (you can use either or both):

### Option A: Slack Android App (Uses your `SLACK_BOT_TOKEN`)
1. Install the **Slack** app on your Android phone and sign in to your workspace.
2. Create a Slack App at [api.slack.com/apps](https://api.slack.com/apps) → **OAuth & Permissions** → add Bot Token Scopes: `chat:write` and `chat:write.public`.
3. Install the app to your workspace and copy your `xoxb-...` token into `SLACK_BOT_TOKEN` and the target channel ID into `SLACK_CHANNEL_ID`.
4. **Pro Tip for Guaranteed Android Lockscreen Push**: Set `SLACK_MENTION_USER_ID=U0123456789` (your Slack Member ID, found under your Slack Profile → `⋮` → *Copy member ID*). Every high-conviction alert will `<@mention>` you so Slack immediately pushes a notification to your Android phone even if channel notifications are set to *"Mentions only"*.

### Option B: Direct Android Push via `ntfy.sh` (Free, Open-Source, 60-Second Setup)
Want dedicated Android notifications with **High Priority / Urgent vibration** on IPO Closing Day and **one-tap buttons** (*"Open on Groww"*, *"Chittorgarh"*) in your Android notification drawer?
1. Install the free **[ntfy](https://play.google.com/store/apps/details?id=io.heckel.ntfy)** app on your Android phone from Google Play.
2. Open the app, tap `+`, and subscribe to a unique secret topic name (e.g. `aviral-ipo-alpha-9482`).
3. Set `NTFY_TOPIC=aviral-ipo-alpha-9482` in your `.env` or GitHub Actions Repository Secrets.
4. Whenever an actionable IPO is found (especially `CLOSING_TODAY`), your Android phone receives an instant push notification with action buttons!

---

## 🛠️ Quick Start (Local Usage)

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env and add your SLACK_BOT_TOKEN and SLACK_CHANNEL_ID (and optional NTFY_TOPIC)

# 3. Run a live scan in dry-run mode (prints full quantitative scorecards in terminal)
npm run scan

# 4. Run and dispatch live alerts to Slack + Android
npm start

# 5. Force send an alert right now for testing your Slack token / Android phone
npx tsx src/index.ts --force-alert
```

---

## ⚙️ Automated GitHub Actions Setup (Free Serverless Cron)

This repo includes [`.github/workflows/ipo-tracker.yml`](.github/workflows/ipo-tracker.yml), which runs automatically on weekdays at:
- **10:15 AM IST** (Morning IPO Open & GMP check)
- **01:45 PM IST** (Crucial Final-Day QIB Subscription check right before the **3:50 PM HNI / 4:50 PM Retail UPI cut-off**)

### Add Your Secrets in GitHub:
Go to **Settings → Secrets and variables → Actions → New repository secret** in your GitHub repo and add:
- `SLACK_BOT_TOKEN`: Your `xoxb-...` Slack Bot OAuth token
- `SLACK_CHANNEL_ID`: Your Slack Channel ID (e.g., `C0123456789`)
- `SLACK_MENTION_USER_ID`: *(Optional)* Your Slack Member ID (e.g., `U0123456789`) for guaranteed mobile push
- `NTFY_TOPIC`: *(Optional)* Your secret `ntfy.sh` topic name for direct Android push notifications
