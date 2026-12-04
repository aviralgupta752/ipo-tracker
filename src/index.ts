import { evaluateIPO } from './analyzer/scoringEngine.js';
import { loadConfig } from './config.js';
import { sendAndroidNtfyAlert } from './notifiers/ntfyNotifier.js';
import { sendSlackAlert } from './notifiers/slackNotifier.js';
import { fetchAllEnrichedIPOs } from './services/dataAggregator.js';
import {
  loadAlertState,
  recordAlertSent,
  saveAlertState,
  shouldAlertForIPO,
} from './state/alertStore.js';
import { EvaluatedIPO } from './types/ipo.js';

function formatScoreCard(ev: EvaluatedIPO): string {
  const { ipo, lotteryEv } = ev;
  const lines = [
    '================================================================================',
    `🏢 ${ipo.companyName} (${ipo.symbol}) [${ipo.segment}] — Status: ${ipo.status}`,
    `   ${ev.tierHeadline}`,
    '--------------------------------------------------------------------------------',
    `📅 Dates        : Open ${ipo.openDate ?? 'TBA'} -> Close ${ipo.closeDate ?? 'TBA'} | Listing: ${ipo.listingDate ?? 'TBA'}`,
    `💵 Issue & Lot  : Price ₹${ipo.minPrice ?? '-'} - ₹${ipo.maxPrice ?? '-'} | Lot: ${ipo.lotSize ?? '-'} sh (₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')}) | Size: ₹${ipo.issueStructure.totalIssueSizeCr ?? '-'} Cr`,
    `💎 Gem Score    : ${ev.fundamentalGemScore}/100 (12M Fundamental Target Upside: +${lotteryEv.estimated12MonthFundamentalUpsidePct}%)`,
    `🎰 Lottery Score: ${ev.listingLotteryScore}/100 (Live GMP: +₹${ipo.sentiment.gmpRupees ?? 0} / ${ipo.sentiment.gmpPct ?? 0}%)`,
    `🎯 Allotment    : ${lotteryEv.retailAllotmentProbabilityPct}% Odds (${lotteryEv.allotmentDifficultyLabel})`,
    `📈 Expected Gain: +₹${lotteryEv.expectedListingGainIfAllottedRupees.toLocaleString('en-IN')} (+${lotteryEv.expectedListingGainIfAllottedPct}%) if allotted | Prob-Adj EV/App: ₹${lotteryEv.probabilityAdjustedEvPerAppRupees.toLocaleString('en-IN')}`,
    `📐 Valuation    : P/E ${ipo.issueStructure.peRatio ?? 'N/A'}x | Anchor: ${ipo.issueStructure.hasAnchorInvestor ? '✅ Yes' : 'N/A'} | Fresh Issue: ${ipo.issueStructure.freshIssuePct ?? 'N/A'}% (OFS: ${ipo.issueStructure.ofsPct ?? 'N/A'}%)`,
    `📊 Subscription : Total ${ipo.subscription.total ?? '-'}x (QIB: ${ipo.subscription.qib ?? '-'}x | NII: ${ipo.subscription.nii ?? '-'}x | Retail: ${ipo.subscription.retail ?? '-'}x)`,
    `📉 Financials   : Rev CAGR: ${ipo.financials.revenueCagrPct ?? 'N/A'}% | PAT CAGR: ${ipo.financials.patCagrPct ?? 'N/A'}% | PAT Margin: ${ipo.financials.latestPatMarginPct ?? 'N/A'}%`,
    `🧭 Playbook     : ${ev.biddingStrategy}`,
  ];

  if (ev.keyTakeaways.length > 0) {
    lines.push(`✅ Highlights   : ${ev.keyTakeaways.join(' | ')}`);
  }
  if (ev.redFlags.length > 0) {
    lines.push(`⚠️ Red Flags    : ${ev.redFlags.join(' | ')}`);
  }
  return lines.join('\n');
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has('--dry-run') || args.has('--scan');
  const forceAll = args.has('--force-alert');
  const includeSme = args.has('--include-sme');

  const config = loadConfig(includeSme ? { ipoSegment: 'ALL' } : undefined);

  console.log(
    `🔍 Scanning Indian ${config.ipoSegment} IPOs across Groww, Chittorgarh & InvestorGain...`
  );

  const enrichedIPOs = await fetchAllEnrichedIPOs(config.ipoSegment);
  if (enrichedIPOs.length === 0) {
    console.log('ℹ️ No active or upcoming IPOs found from public feeds.');
    return;
  }

  const evaluatedList = enrichedIPOs
    .map((ipo) => evaluateIPO(ipo))
    .sort((a, b) => {
      // Prioritize CLOSING_TODAY > OPEN > UPCOMING > CLOSED, then by compositeScore desc
      const statusOrder: Record<string, number> = {
        CLOSING_TODAY: 4,
        OPEN: 3,
        UPCOMING: 2,
        CLOSED: 1,
        LISTED: 0,
      };
      const statusDiff = (statusOrder[b.ipo.status] ?? 0) - (statusOrder[a.ipo.status] ?? 0);
      if (statusDiff !== 0) return statusDiff;
      return b.compositeScore - a.compositeScore;
    });

  console.log(`\n📊 Evaluated ${evaluatedList.length} IPO(s):\n`);
  for (const ev of evaluatedList) {
    console.log(formatScoreCard(ev));
  }
  console.log('================================================================================\n');

  const state = loadAlertState();
  const candidatesForAlert = evaluatedList.filter((ev) => {
    if (config.alertMode === 'ALL' || forceAll) return true;
    const isActionableStatus = ['CLOSING_TODAY', 'OPEN', 'UPCOMING'].includes(ev.ipo.status);
    const meetsScore =
      ev.fundamentalGemScore >= config.minAlertScore ||
      ev.listingLotteryScore >= config.minAlertScore;
    const isWorthwhileTier = ev.convictionTier !== 'AVOID';
    return isActionableStatus && meetsScore && isWorthwhileTier && shouldAlertForIPO(ev, state);
  });

  if (isDryRun) {
    console.log(
      `🧪 Dry-run mode active: ${candidatesForAlert.length} IPO(s) qualified for Slack & Android alerts (no external notifications sent).`
    );
    return;
  }

  if (candidatesForAlert.length === 0) {
    console.log('✅ No new high-conviction IPO alerts to dispatch right now.');
    return;
  }

  console.log(
    `🚀 Dispatching alerts for ${candidatesForAlert.length} high-conviction IPO(s)...`
  );

  const [slackRes, ntfyRes] = await Promise.all([
    sendSlackAlert(candidatesForAlert, config),
    sendAndroidNtfyAlert(candidatesForAlert, config),
  ]);

  if (slackRes.sent) {
    console.log(`✅ Slack alert sent via ${slackRes.channel}.`);
  } else {
    console.log(`ℹ️ Slack alert skipped/failed: ${slackRes.error}`);
  }

  if (ntfyRes.sent) {
    console.log(`📱 Android ntfy push notification sent (${ntfyRes.count} alert(s)).`);
  } else if (config.ntfyTopic) {
    console.log(`ℹ️ Android ntfy push failed: ${ntfyRes.error}`);
  }

  if (slackRes.sent || ntfyRes.sent) {
    recordAlertSent(candidatesForAlert, state);
    saveAlertState(state);
  }
}

main().catch((err) => {
  console.error('❌ Fatal error running IPO tracker:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
