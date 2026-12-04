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
    const isUrgent =
      ipo.status === 'CLOSING_TODAY' &&
      (item.convictionTier === 'HIGH_CONVICTION_GEM' ||
        item.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD' ||
        item.convictionTier === 'PURE_LISTING_LOTTERY');

    const priority = isUrgent ? 'high' : 'default';
    const tags =
      item.convictionTier === 'HIGH_CONVICTION_GEM'
        ? 'gem,chart_with_upwards_trend,india'
        : item.convictionTier === 'BLOCKBUSTER_LOTTERY_AND_HOLD'
          ? 'rocket,moneybag,fire'
          : 'slot_machine,bell';

    const title = `${ipo.companyName} (${ipo.status.replace('_', ' ')}) — Gem ${item.fundamentalGemScore} | GMP ${ipo.sentiment.gmpPct ?? 0}%`;

    const bodyLines = [
      `${item.tierHeadline}`,
      `• Allotment Odds: ${lotteryEv.retailAllotmentProbabilityPct}% (${lotteryEv.allotmentDifficultyLabel})`,
      `• Lot Cost: ₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')} | Est. Listing Pop: +₹${lotteryEv.expectedListingGainIfAllottedRupees.toLocaleString('en-IN')} (+${lotteryEv.expectedListingGainIfAllottedPct}%)`,
      `• 12M Fundamental Upside Est: +${lotteryEv.estimated12MonthFundamentalUpsidePct}% | P/E: ${ipo.issueStructure.peRatio ?? 'N/A'}x | Fresh Issue: ${ipo.issueStructure.freshIssuePct ?? 'N/A'}%`,
      `• Sub: Total ${ipo.subscription.total ?? '-'}x (QIB ${ipo.subscription.qib ?? '-'}x, Retail ${ipo.subscription.retail ?? '-'}x)`,
      `Playbook: ${item.biddingStrategy}`,
    ];

    const actions: string[] = [];
    if (ipo.links.growwUrl) {
      actions.push(`view, Open on Groww, ${ipo.links.growwUrl}`);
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
    };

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
