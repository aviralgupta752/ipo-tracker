import { evaluateIPO } from './analyzer/scoringEngine.js';
import { loadConfig, TrackerConfig } from './config.js';
import { sendAndroidNtfyAlert, sendNtfyHeartbeat, sendNtfySkipDigest } from './notifiers/ntfyNotifier.js';
import { fetchAllEnrichedIPOs } from './services/dataAggregator.js';
import {
  AlertStateFile,
  loadAlertState,
  recordAlertSent,
  saveAlertState,
  shouldAlertForIPO,
} from './state/alertStore.js';
import { EvaluatedIPO } from './types/ipo.js';
import { istDateString, istMinutesOfDay, istTimeString } from './utils/date.js';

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

/**
 * Sends the "tracker is alive" push at most once per IST day (unless forced),
 * and records it in the state file so the next run that day stays quiet.
 */
async function maybeSendHeartbeat(
  evaluated: EvaluatedIPO[],
  config: TrackerConfig,
  state: AlertStateFile,
  opts: { force: boolean; feedsEmpty: boolean; isTest?: boolean }
): Promise<void> {
  const istDate = istDateString();
  if (!opts.force && state.lastHeartbeatDate === istDate) {
    console.log(`💤 Heartbeat already sent today (${istDate} IST); skipping.`);
    return;
  }
  const res = await sendNtfyHeartbeat(
    { istDate, istTime: istTimeString(), evaluated, feedsEmpty: opts.feedsEmpty, isTest: opts.isTest },
    config
  );
  if (res.sent) {
    console.log(`💓 Heartbeat push sent to topic "${config.ntfyTopic}".`);
    state.lastHeartbeatDate = istDate;
    saveAlertState(state);
  } else {
    console.error(`❌ Heartbeat push failed: ${res.error}`);
    process.exitCode = 1;
  }
}

/** Sends the "do NOT apply" digest at most once per IST day. Returns true if sent. */
async function maybeSendSkipDigest(
  skips: EvaluatedIPO[],
  config: TrackerConfig,
  state: AlertStateFile,
  force: boolean
): Promise<boolean> {
  const istDate = istDateString();
  if (skips.length === 0) return false;
  if (!force && state.lastSkipDigestDate === istDate) {
    console.log('💤 Skip digest already sent today; skipping.');
    return false;
  }
  const res = await sendNtfySkipDigest(skips, istTimeString(), config);
  if (res.sent) {
    console.log(`🚫 Skip digest sent for ${skips.length} IPO(s).`);
    state.lastSkipDigestDate = istDate;
    saveAlertState(state);
    return true;
  }
  console.error(`❌ Skip digest failed: ${res.error}`);
  return false;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has('--dry-run') || args.has('--scan');
  const forceAll = args.has('--force-alert');
  const includeSme = args.has('--include-sme');
  const isTestNotify = args.has('--test-notify');

  const config = loadConfig(includeSme ? { ipoSegment: 'ALL' } : undefined);

  // Alerts fire from 2:00 PM IST (configurable) so QIB/NII numbers are mostly in.
  if (!isDryRun && !forceAll && !isTestNotify && istMinutesOfDay() < config.alertNotBeforeIstMinutes) {
    console.log(`⏳ Before alert window (${istTimeString()} IST < not-before gate); nothing sent.`);
    return;
  }

  console.log(
    `🔍 Scanning Indian ${config.ipoSegment} IPOs across Groww, Chittorgarh & InvestorGain...`
  );

  const state = loadAlertState();
  const enrichedIPOs = await fetchAllEnrichedIPOs(config.ipoSegment);
  if (enrichedIPOs.length === 0) {
    console.log('⚠️ No IPOs returned from any public feed (sources may be down or blocking the runner).');
    if (!isDryRun) {
      await maybeSendHeartbeat([], config, state, { force: forceAll || isTestNotify, feedsEmpty: true });
    }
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

  if (isTestNotify) {
    await maybeSendHeartbeat(evaluatedList, config, state, { force: true, feedsEmpty: false, isTest: true });
    return;
  }

  const passesApplyFilter = (ev: EvaluatedIPO): boolean =>
    (ev.fundamentalGemScore >= config.minAlertScore ||
      ev.listingLotteryScore >= config.minAlertScore) &&
    (ev.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD' ||
      ev.convictionTier === 'HIGH_CONVICTION_GEM' ||
      ev.convictionTier === 'PURE_LISTING_LOTTERY');

  // IPOs closing today that fail the filter: told to the user as "do NOT apply".
  const skipList = evaluatedList.filter(
    (ev) => ev.ipo.status === 'CLOSING_TODAY' && !passesApplyFilter(ev)
  );

  const candidatesForAlert = evaluatedList.filter((ev) => {
    const meetsScore = passesApplyFilter(ev);
    const isActionableBuyTier = meetsScore;

    if (config.alertMode === 'ALL') {
      return isActionableBuyTier && meetsScore;
    }

    const matchesStatusWindow =
      config.alertMode === 'OPEN_AND_CLOSING'
        ? ev.ipo.status === 'CLOSING_TODAY' || ev.ipo.status === 'OPEN'
        : ev.ipo.status === 'CLOSING_TODAY';

    if (!matchesStatusWindow || !meetsScore || !isActionableBuyTier) {
      return false;
    }

    return forceAll ? true : shouldAlertForIPO(ev, state);
  });

  if (isDryRun) {
    console.log(
      `🧪 Dry-run mode active: ${candidatesForAlert.length} IPO(s) qualified for Android ntfy alerts (no external notifications sent).`
    );
    return;
  }

  if (candidatesForAlert.length === 0) {
    console.log('✅ No new high-conviction IPO alerts to dispatch right now.');
    const digestSent = await maybeSendSkipDigest(skipList, config, state, forceAll);
    if (digestSent) {
      // The digest already proves the tracker is alive; avoid a second push.
      state.lastHeartbeatDate = istDateString();
      saveAlertState(state);
    } else {
      await maybeSendHeartbeat(evaluatedList, config, state, { force: forceAll, feedsEmpty: false });
    }
    return;
  }

  console.log(
    `🚀 Dispatching Android ntfy alerts for ${candidatesForAlert.length} high-conviction IPO(s) to topic "${config.ntfyTopic}"...`
  );

  const ntfyRes = await sendAndroidNtfyAlert(candidatesForAlert, config);

  if (ntfyRes.sent) {
    console.log(`📱 Android ntfy push notification sent (${ntfyRes.count} alert(s)).`);
    recordAlertSent(candidatesForAlert, state);
    saveAlertState(state);
  } else {
    console.error(`❌ Android ntfy push failed: ${ntfyRes.error ?? 'unknown error'}`);
    process.exitCode = 1;
  }
  await maybeSendSkipDigest(skipList, config, state, forceAll);
  if (ntfyRes.sent && ntfyRes.error) {
    console.error(`⚠️ Some ntfy pushes failed: ${ntfyRes.error}`);
  }
}

main().catch((err) => {
  console.error('❌ Fatal error running IPO tracker:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
