import { TrackerConfig } from '../config.js';
import { EvaluatedIPO } from '../types/ipo.js';

export async function sendAndroidNtfyAlert(
  evaluatedList: EvaluatedIPO[],
  config: TrackerConfig
): Promise<{ sent: boolean; count: number; error?: string }> {
  if (!config.ntfyTopic) {
    return { sent: false, count: 0, error: 'NTFY_TOPIC not configured' };
  }

  // Validate topic name to safe characters only
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(config.ntfyTopic)) {
    return { sent: false, count: 0, error: 'Invalid NTFY_TOPIC format' };
  }

  let sentCount = 0;
  let lastError: string | undefined;
  const endpoint = `${config.ntfyServer.replace(/\/$/, '')}/${encodeURIComponent(config.ntfyTopic)}`;

  for (const item of evaluatedList) {
    const { ipo, lotteryEv } = item;
    const isHighConviction =
      item.convictionTier === 'HIGH_CONVICTION_GEM' ||
      item.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD' ||
      item.convictionTier === 'PURE_LISTING_LOTTERY';

    const priority = ipo.status === 'CLOSING_TODAY' && isHighConviction ? 'high' : 'default';
    const tags =
      item.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD'
        ? 'rocket,moneybag,fire'
        : item.convictionTier === 'HIGH_CONVICTION_GEM'
          ? 'gem,chart_with_upwards_trend'
          : 'slot_machine,bell';

    const actionShort =
      item.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD'
        ? 'STRONG APPLY (All PANs)'
        : item.convictionTier === 'HIGH_CONVICTION_GEM'
          ? 'APPLY (High Allotment Gem)'
          : item.convictionTier === 'PURE_LISTING_LOTTERY'
            ? 'APPLY (Listing Flip Only)'
            : 'REVIEW';

    const title = `${actionShort}: ${ipo.companyName} (Closes Today)`;

    const bodyLines: string[] = [
      `**${item.tierHeadline}**`,
      `⏰ **Cut-off Today:** 3:50 PM (HNI) / 4:50 PM (UPI Retail)`,
      ``,
      `🎯 **DECISION SNAPSHOT (Imp. Points First)**`,
      `• **Verdict:** ${item.recommendedAction}`,
      `• **Allotment Odds:** **${lotteryEv.retailAllotmentProbabilityPct}%** (${lotteryEv.allotmentDifficultyLabel})`,
      `• **Lot Cost:** **₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')}** (${ipo.lotSize ?? '-'} sh @ ₹${ipo.maxPrice ?? '-'})`,
      `• **Est. Listing Pop:** **+₹${lotteryEv.expectedListingGainIfAllottedRupees.toLocaleString('en-IN')} (+${lotteryEv.expectedListingGainIfAllottedPct}%)** | Live GMP: **+₹${ipo.sentiment.gmpRupees ?? 0} (${ipo.sentiment.gmpPct ?? 0}%)**`,
      `• **12M Fundamental Target:** **+${lotteryEv.estimated12MonthFundamentalUpsidePct}%** (Gem Score: **${item.fundamentalGemScore}/100** | Lottery Score: **${item.listingLotteryScore}/100**)`,
      ``,
      `🧭 **ACTION PLAYBOOK**`,
      `${item.biddingStrategy}`,
      ``,
      `📊 **FINAL-DAY NUMBERS**`,
      `• **Subscription:** Total **${ipo.subscription.total ?? '-'}x** (QIB: **${ipo.subscription.qib ?? '-'}x** | NII: **${ipo.subscription.nii ?? '-'}x** | Retail: **${ipo.subscription.retail ?? '-'}x**)`,
      `• **Valuation & Issue:** P/E **${ipo.issueStructure.peRatio ?? 'N/A'}x** | Fresh Issue: **${ipo.issueStructure.freshIssuePct ?? 'N/A'}%** | Anchor: **${ipo.issueStructure.hasAnchorInvestor ? 'Yes ✅' : 'N/A'}**`,
      `• **3Y Growth:** Rev CAGR **${ipo.financials.revenueCagrPct ?? 'N/A'}%** | PAT CAGR **${ipo.financials.patCagrPct ?? 'N/A'}%** | PAT Margin **${ipo.financials.latestPatMarginPct ?? 'N/A'}%**`,
    ];

    if (item.keyTakeaways.length > 0) {
      bodyLines.push(``, `✅ **Why Invest:**`, ...item.keyTakeaways.slice(0, 3).map((t) => `• ${t}`));
    }
    if (item.redFlags.length > 0) {
      bodyLines.push(``, `⚠️ **Key Risks:**`, ...item.redFlags.slice(0, 2).map((r) => `• ${r}`));
    }

    const actions: string[] = [];
    if (ipo.links.growwUrl) {
      actions.push(`view, Apply on Groww, ${ipo.links.growwUrl}`);
    }
    if (ipo.links.chittorgarhUrl) {
      actions.push(`view, Chittorgarh, ${ipo.links.chittorgarhUrl}`);
    } else if (ipo.links.investorGainUrl) {
      actions.push(`view, Live GMP, ${ipo.links.investorGainUrl}`);
    }

    const headers: Record<string, string> = {
      Title: title.replace(/[^\x20-\x7E]/g, '').trim(),
      Priority: priority,
      Tags: tags,
      Markdown: 'yes',
    };

    if (ipo.links.growwUrl) {
      headers['Click'] = ipo.links.growwUrl;
    }

    if (actions.length > 0) {
      headers['Actions'] = actions.join('; ');
    }
    if (config.ntfyToken) {
      headers['Authorization'] = `Bearer ${config.ntfyToken}`;
    }

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: bodyLines.join('\n'),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        sentCount++;
      } else {
        lastError = `ntfy responded HTTP ${res.status} for ${ipo.companyName}`;
      }
    } catch (err) {
      // Continue sending remaining alerts
      lastError = `ntfy request failed for ${ipo.companyName}: ${err instanceof Error ? err.message : err}`;
    }
  }

  return { sent: sentCount > 0, count: sentCount, error: lastError };
}

export interface HeartbeatSummary {
  istDate: string;
  istTime: string;
  evaluated: EvaluatedIPO[];
  /** True when every data feed came back empty (likely blocked / changed). */
  feedsEmpty: boolean;
  isTest?: boolean;
}

const TIER_SHORT: Record<EvaluatedIPO['convictionTier'], string> = {
  BLOCKBUSTER_LOTTERY_AND_HOLD: 'Blockbuster',
  HIGH_CONVICTION_GEM: 'Gem',
  PURE_LISTING_LOTTERY: 'Listing flip',
  WATCHLIST_WAIT_DAY3: 'Watchlist',
  AVOID: 'Avoid',
};

/**
 * "Tracker is alive" push, sent when a run finds nothing worth acting on,
 * so silence on the phone always means something is broken.
 */
export async function sendNtfyHeartbeat(
  summary: HeartbeatSummary,
  config: TrackerConfig
): Promise<{ sent: boolean; error?: string }> {
  const endpoint = `${config.ntfyServer.replace(/\/$/, '')}/${encodeURIComponent(config.ntfyTopic)}`;
  const { evaluated, feedsEmpty } = summary;

  const count = (status: string) => evaluated.filter((e) => e.ipo.status === status).length;
  const active = evaluated.filter(
    (e) => e.ipo.status === 'CLOSING_TODAY' || e.ipo.status === 'OPEN'
  );

  let title: string;
  const bodyLines: string[] = [];

  if (feedsEmpty) {
    title = 'IPO Tracker WARNING: no data from feeds';
    bodyLines.push(
      `⚠️ Run at ${summary.istTime} IST got **0 IPOs** from Groww, Chittorgarh and InvestorGain.`,
      'A source may be blocking the runner or have changed its format. Check the GitHub Actions log.'
    );
  } else {
    title = summary.isTest
      ? 'IPO Tracker test: notifications work'
      : 'IPO Tracker OK: nothing to apply for today';
    bodyLines.push(
      `✅ Scanned **${evaluated.length}** IPO(s) at ${summary.istTime} IST. No actionable IPO closes today.`,
      `Closing today: ${count('CLOSING_TODAY')} | Open: ${count('OPEN')} | Upcoming: ${count('UPCOMING')}`
    );
    if (active.length > 0) {
      bodyLines.push('', '**Open now:**');
      for (const e of active.slice(0, 6)) {
        bodyLines.push(
          `• ${e.ipo.companyName}: ${TIER_SHORT[e.convictionTier]} (Gem ${e.fundamentalGemScore} / Lottery ${e.listingLotteryScore}), closes ${e.ipo.closeDate ?? 'TBA'}`
        );
      }
    }
  }

  const headers: Record<string, string> = {
    Title: title,
    Priority: feedsEmpty ? 'default' : 'low',
    Tags: feedsEmpty ? 'warning' : 'white_check_mark',
    Markdown: 'yes',
  };
  if (config.ntfyToken) {
    headers['Authorization'] = `Bearer ${config.ntfyToken}`;
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: bodyLines.join('\n'),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? { sent: true } : { sent: false, error: `ntfy responded HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Why an IPO closing today is NOT worth applying to, in one short line. */
function skipReason(e: EvaluatedIPO): string {
  const reasons = [...e.redFlags];
  if (reasons.length === 0) {
    const weakest = [...e.fundamentalBreakdown].sort(
      (a, b) => a.score / a.maxScore - b.score / b.maxScore
    )[0];
    if (weakest) reasons.push(`Weak ${weakest.parameter} (${weakest.valueDisplay})`);
  }
  if (reasons.length === 0) reasons.push('Scores below apply thresholds');
  return reasons.slice(0, 3).join('; ');
}

/**
 * "Do NOT apply" digest: IPOs closing today that failed the apply criteria,
 * with the reasons, so a missing alert is explained rather than ambiguous.
 */
export async function sendNtfySkipDigest(
  skips: EvaluatedIPO[],
  istTime: string,
  config: TrackerConfig
): Promise<{ sent: boolean; error?: string }> {
  const endpoint = `${config.ntfyServer.replace(/\/$/, '')}/${encodeURIComponent(config.ntfyTopic)}`;
  const bodyLines: string[] = [`Checked at ${istTime} IST. These close today but did **not** pass the apply filter:`, ''];
  for (const e of skips.slice(0, 8)) {
    const { ipo, lotteryEv } = e;
    bodyLines.push(
      `🚫 **${ipo.companyName}** — ${TIER_SHORT[e.convictionTier]} (Gem ${e.fundamentalGemScore} / Lottery ${e.listingLotteryScore})`,
      `• Why skip: ${skipReason(e)}`,
      `• GMP ${ipo.sentiment.gmpPct ?? 0}% | Retail ${ipo.subscription.retail ?? '-'}x (~${lotteryEv.retailAllotmentProbabilityPct}% odds) | P/E ${ipo.issueStructure.peRatio ?? 'N/A'}x`,
      ''
    );
  }
  const headers: Record<string, string> = {
    Title: `Do NOT apply: ${skips.length} IPO(s) closing today`,
    Priority: 'default',
    Tags: 'no_entry_sign',
    Markdown: 'yes',
  };
  if (config.ntfyToken) headers['Authorization'] = `Bearer ${config.ntfyToken}`;
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: bodyLines.join('\n').trim(),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? { sent: true } : { sent: false, error: `ntfy responded HTTP ${res.status}` };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}
