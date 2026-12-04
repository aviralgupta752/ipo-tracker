import { TrackerConfig } from '../config.js';
import { EvaluatedIPO } from '../types/ipo.js';

function statusBadge(status: EvaluatedIPO['ipo']['status']): string {
  switch (status) {
    case 'CLOSING_TODAY':
      return '🚨 CLOSING TODAY (Apply before 3:50 PM / 4:50 PM IST)';
    case 'OPEN':
      return '🟢 BIDDING OPEN';
    case 'UPCOMING':
      return '🗓️ UPCOMING';
    case 'CLOSED':
      return '🔒 BIDDING CLOSED';
    case 'LISTED':
      return '📈 LISTED';
  }
}

export function buildSlackBlocksForIPO(
  evaluated: EvaluatedIPO,
  mentionUserId?: string | null
): Record<string, unknown>[] {
  const { ipo, lotteryEv } = evaluated;
  const mentionPrefix =
    mentionUserId && /^[UW][A-Z0-9]+$/i.test(mentionUserId) ? `<@${mentionUserId}> ` : '';

  const gmpDisplay =
    ipo.sentiment.gmpRupees !== null
      ? `+₹${ipo.sentiment.gmpRupees} (${ipo.sentiment.gmpPct ?? 0}%)`
      : '₹0 (0%)';

  const subDisplay = `Total: *${ipo.subscription.total ?? '-'}x* (QIB: ${ipo.subscription.qib ?? '-'}x | NII: ${ipo.subscription.nii ?? '-'}x | Retail: ${ipo.subscription.retail ?? '-'}x)`;

  const freshVsOfsDisplay =
    ipo.issueStructure.freshIssuePct !== null
      ? `*${ipo.issueStructure.freshIssuePct}% Fresh* / ${ipo.issueStructure.ofsPct ?? Number((100 - ipo.issueStructure.freshIssuePct).toFixed(1))}% OFS`
      : `Total Size: ₹${ipo.issueStructure.totalIssueSizeCr ?? '-'} Cr`;

  const growthDisplay =
    ipo.financials.revenueCagrPct !== null || ipo.financials.patCagrPct !== null
      ? `Rev CAGR: *${ipo.financials.revenueCagrPct ?? '-'}%* | PAT CAGR: *${ipo.financials.patCagrPct ?? '-'}%* | Margin: *${ipo.financials.latestPatMarginPct ?? '-'}%*`
      : 'RHP Financials Pending';

  const takeawaysText =
    evaluated.keyTakeaways.length > 0
      ? evaluated.keyTakeaways.map((t) => `• ✅ ${t}`).join('\n')
      : '• Balanced fundamental & market profile';

  const redFlagsText =
    evaluated.redFlags.length > 0
      ? '\n' + evaluated.redFlags.map((r) => `• ⚠️ ${r}`).join('\n')
      : '';

  const actionLinks: string[] = [];
  if (ipo.links.growwUrl) actionLinks.push(`<${ipo.links.growwUrl}|📈 View / Apply on Groww>`);
  if (ipo.links.chittorgarhUrl)
    actionLinks.push(`<${ipo.links.chittorgarhUrl}|📊 Chittorgarh Analysis>`);
  if (ipo.links.investorGainUrl)
    actionLinks.push(`<${ipo.links.investorGainUrl}|🔥 Live GMP Tracker>`);
  if (ipo.links.rhpDocumentUrl) actionLinks.push(`<${ipo.links.rhpDocumentUrl}|📄 RHP PDF>`);

  return [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${ipo.companyName} (${ipo.symbol}) — ${evaluated.tierHeadline}`.slice(0, 150),
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `${mentionPrefix}*Status:* ${statusBadge(ipo.status)} | *Dates:* ${ipo.openDate ?? 'TBA'} → ${ipo.closeDate ?? 'TBA'} (Listing: ${ipo.listingDate ?? 'TBA'})\n*Verdict:* *${evaluated.recommendedAction}*`,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*💎 Fundamental Gem Score:*\n*${evaluated.fundamentalGemScore}/100* (12M Upside Est: *+${lotteryEv.estimated12MonthFundamentalUpsidePct}%*)`,
        },
        {
          type: 'mrkdwn',
          text: `*🎰 Listing Momentum Score:*\n*${evaluated.listingLotteryScore}/100* (GMP: *${gmpDisplay}*)`,
        },
        {
          type: 'mrkdwn',
          text: `*🎯 Retail Allotment Odds:*\n*${lotteryEv.retailAllotmentProbabilityPct}%* (${lotteryEv.allotmentDifficultyLabel})`,
        },
        {
          type: 'mrkdwn',
          text: `*💰 Lot Cost & Expected Gain:*\n₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')} (${ipo.lotSize ?? '-'} sh @ ₹${ipo.maxPrice ?? '-'}) → Est. *+₹${lotteryEv.expectedListingGainIfAllottedRupees.toLocaleString('en-IN')}* (EV/App: ₹${lotteryEv.probabilityAdjustedEvPerAppRupees.toLocaleString('en-IN')})`,
        },
        {
          type: 'mrkdwn',
          text: `*📐 Valuation & Issue Split:*\nP/E: *${ipo.issueStructure.peRatio ?? 'N/A'}x* | Anchor: *${ipo.issueStructure.hasAnchorInvestor ? '✅ Yes' : 'N/A'}*\n${freshVsOfsDisplay}`,
        },
        {
          type: 'mrkdwn',
          text: `*📊 Subscription & Growth:*\n${subDisplay}\n${growthDisplay}`,
        },
      ],
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*🧭 Anti-Lottery Bidding Playbook:*\n>${evaluated.biddingStrategy}\n\n*Key Highlights & Risks:*\n${takeawaysText}${redFlagsText}`,
      },
    },
    ...(actionLinks.length > 0
      ? [
          {
            type: 'context',
            elements: [
              {
                type: 'mrkdwn',
                text: actionLinks.join('   |   '),
              },
            ],
          },
        ]
      : []),
    {
      type: 'divider',
    },
  ];
}

export async function sendSlackAlert(
  evaluatedList: EvaluatedIPO[],
  config: TrackerConfig
): Promise<{ sent: boolean; channel: string; error?: string }> {
  if (evaluatedList.length === 0) {
    return { sent: false, channel: 'none', error: 'No IPOs to alert' };
  }

  const allBlocks: Record<string, unknown>[] = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `🔔 *IPO Alpha Tracker Alert* — Evaluated *${evaluatedList.length}* actionable Mainboard IPO(s) combining *Fundamental Gem Analysis (High Allotment Odds)* + *Listing-Pop Lottery EV*:`,
      },
    },
    {
      type: 'divider',
    },
  ];

  for (const item of evaluatedList) {
    allBlocks.push(...buildSlackBlocksForIPO(item, config.slackMentionUserId));
  }

  const fallbackText = evaluatedList
    .map(
      (e) =>
        `${e.ipo.companyName}: Gem Score ${e.fundamentalGemScore}/100 | Lottery Score ${e.listingLotteryScore}/100 | Allotment Odds ${e.lotteryEv.retailAllotmentProbabilityPct}% -> ${e.recommendedAction}`
    )
    .join('\n');

  // Primary: SLACK_WEBHOOK_URL (Incoming Webhook)
  if (config.slackWebhookUrl) {
    try {
      const res = await fetch(config.slackWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: fallbackText,
          blocks: allBlocks.slice(0, 50),
        }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        return { sent: false, channel: 'slack-webhook', error: `HTTP ${res.status}` };
      }
      return { sent: true, channel: 'slack-webhook' };
    } catch (err) {
      return {
        sent: false,
        channel: 'slack-webhook',
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  // Fallback: SLACK_BOT_TOKEN + SLACK_CHANNEL_ID
  if (config.slackBotToken && config.slackChannelId) {
    try {
      const res = await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.slackBotToken}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          channel: config.slackChannelId,
          text: fallbackText,
          blocks: allBlocks.slice(0, 50), // Slack limit is 50 blocks per message
          unfurl_links: false,
        }),
        signal: AbortSignal.timeout(12_000),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        return {
          sent: false,
          channel: 'slack-bot-api',
          error: data.error || `HTTP ${res.status}`,
        };
      }
      return { sent: true, channel: 'slack-bot-api' };
    } catch (err) {
      return {
        sent: false,
        channel: 'slack-bot-api',
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  return {
    sent: false,
    channel: 'none',
    error: 'SLACK_WEBHOOK_URL (or SLACK_BOT_TOKEN + SLACK_CHANNEL_ID) not configured',
  };
}
