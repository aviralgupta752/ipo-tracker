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
      }
    } catch {
      // Continue sending remaining alerts
    }
  }

  return { sent: sentCount > 0, count: sentCount };
}
