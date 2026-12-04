import {
  ConvictionTier,
  EnrichedIPO,
  EvaluatedIPO,
  LotteryExpectedValue,
  ScoreBreakdownItem,
} from '../types/ipo.js';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function calculateLotteryExpectedValue(
  ipo: EnrichedIPO,
  fundamentalGemScore: number
): LotteryExpectedValue {
  const lotCostRupees =
    ipo.minInvestmentRupees ??
    (ipo.lotSize && ipo.maxPrice ? Math.round(ipo.lotSize * ipo.maxPrice) : 15_000);

  const retailSub = ipo.subscription.retail ?? ipo.subscription.total ?? null;
  let retailAllotmentProbabilityPct = 100;
  if (retailSub !== null && retailSub > 1) {
    retailAllotmentProbabilityPct = Number(clamp((1 / retailSub) * 100, 0.5, 100).toFixed(2));
  }

  let allotmentDifficultyLabel: LotteryExpectedValue['allotmentDifficultyLabel'] =
    'EASY (High Odds)';
  if (retailAllotmentProbabilityPct >= 30) {
    allotmentDifficultyLabel = 'EASY (High Odds)';
  } else if (retailAllotmentProbabilityPct >= 10) {
    allotmentDifficultyLabel = 'MODERATE';
  } else if (retailAllotmentProbabilityPct >= 3) {
    allotmentDifficultyLabel = 'HARD (Lottery)';
  } else {
    allotmentDifficultyLabel = 'EXTREME LOTTERY';
  }

  // Expected listing gain % uses GMP % when available, blended with QIB/fundamental signal
  const gmpPct = ipo.sentiment.gmpPct ?? 0;
  const qibSub = ipo.subscription.qib ?? 0;
  let expectedListingGainIfAllottedPct = gmpPct;

  if (expectedListingGainIfAllottedPct === 0 && qibSub >= 10) {
    expectedListingGainIfAllottedPct = clamp(qibSub * 0.4, 5, 25);
  } else if (expectedListingGainIfAllottedPct === 0 && fundamentalGemScore >= 72) {
    expectedListingGainIfAllottedPct = 10;
  }

  const expectedListingGainIfAllottedRupees = Math.round(
    (lotCostRupees * expectedListingGainIfAllottedPct) / 100
  );

  const probabilityAdjustedEvPerAppRupees = Math.round(
    expectedListingGainIfAllottedRupees * (retailAllotmentProbabilityPct / 100)
  );

  // Estimate 12-month fundamental compounding potential
  let estimated12MonthFundamentalUpsidePct = 0;
  const pe = ipo.issueStructure.peRatio;
  const patCagr = ipo.financials.patCagrPct ?? ipo.financials.revenueCagrPct ?? 12;
  const freshPct = ipo.issueStructure.freshIssuePct ?? 50;

  // Base earnings growth contribution
  estimated12MonthFundamentalUpsidePct += clamp(patCagr * 0.85, -10, 35);

  // Valuation multiple expansion/contraction vs 24x Mainboard benchmark
  if (pe !== null && pe > 0) {
    if (pe <= 15) estimated12MonthFundamentalUpsidePct += 20;
    else if (pe <= 22) estimated12MonthFundamentalUpsidePct += 10;
    else if (pe > 40) estimated12MonthFundamentalUpsidePct -= 12;
  }

  // Growth capital bonus from high Fresh Issue %
  if (freshPct >= 75) estimated12MonthFundamentalUpsidePct += 8;
  else if (freshPct < 25) estimated12MonthFundamentalUpsidePct -= 6;

  estimated12MonthFundamentalUpsidePct = Math.round(
    clamp(estimated12MonthFundamentalUpsidePct, -15, 65)
  );

  return {
    lotCostRupees,
    retailAllotmentProbabilityPct,
    expectedListingGainIfAllottedRupees,
    expectedListingGainIfAllottedPct: Number(expectedListingGainIfAllottedPct.toFixed(2)),
    probabilityAdjustedEvPerAppRupees,
    estimated12MonthFundamentalUpsidePct,
    allotmentDifficultyLabel,
  };
}

export function evaluateIPO(ipo: EnrichedIPO): EvaluatedIPO {
  const fundamentalBreakdown: ScoreBreakdownItem[] = [];
  const momentumBreakdown: ScoreBreakdownItem[] = [];
  const keyTakeaways: string[] = [];
  const redFlags: string[] = [];

  // ==========================================================================
  // TRACK 1: FUNDAMENTAL & HIGH-ALLOTMENT GEM SCORE (Max 100 pts)
  // ==========================================================================

  // 1. P/E Valuation Comfort (Max 20 pts)
  const pe = ipo.issueStructure.peRatio;
  let peScore = 10; // Neutral if not yet disclosed
  let peVerdict: ScoreBreakdownItem['verdict'] = 'NEUTRAL';
  let peRationale = 'P/E multiple not yet available; neutral weight assigned.';
  if (pe !== null) {
    if (pe <= 0) {
      peScore = 2;
      peVerdict = 'BEARISH';
      peRationale = `Negative P/E (${pe}x) indicates loss-making operations.`;
      redFlags.push(`Loss-making / negative P/E (${pe}x)`);
    } else if (pe <= 15) {
      peScore = 20;
      peVerdict = 'BULLISH';
      peRationale = `Deep value pricing at ${pe}x P/E leaves substantial post-listing rerating room.`;
      keyTakeaways.push(`Attractive valuation at ${pe}x P/E (high margin of safety)`);
    } else if (pe <= 24) {
      peScore = 16;
      peVerdict = 'BULLISH';
      peRationale = `Reasonable valuation (${pe}x P/E) leaves healthy upside on table for long-term investors.`;
      keyTakeaways.push(`Reasonably valued at ${pe}x P/E`);
    } else if (pe <= 35) {
      peScore = 11;
      peVerdict = 'NEUTRAL';
      peRationale = `Fairly valued (${pe}x P/E); requires sustained earnings growth to justify multiple.`;
    } else if (pe <= 50) {
      peScore = 5;
      peVerdict = 'BEARISH';
      peRationale = `Aggressive pricing (${pe}x P/E) limits immediate fundamental upside.`;
      redFlags.push(`Expensive valuation multiple (${pe}x P/E)`);
    } else {
      peScore = 2;
      peVerdict = 'BEARISH';
      peRationale = `Stretched P/E of ${pe}x prices in years of perfection.`;
      redFlags.push(`Very high P/E (${pe}x) leaves little margin of safety`);
    }
  }
  fundamentalBreakdown.push({
    parameter: 'Valuation (P/E Multiple)',
    score: peScore,
    maxScore: 20,
    valueDisplay: pe !== null ? `${pe}x` : 'N/A',
    verdict: peVerdict,
    rationale: peRationale,
  });

  // 2. Financial Growth & Profitability (Max 25 pts)
  const fin = ipo.financials;
  let finScore = 12; // Neutral default when RHP tables are pending
  let finVerdict: ScoreBreakdownItem['verdict'] = 'NEUTRAL';
  let finRationale = 'Financial history pending full RHP parsing.';

  if (fin.revenueHistory.length >= 2 || fin.profitHistory.length >= 2) {
    finScore = 0;
    const revCagr = fin.revenueCagrPct ?? 0;
    const patCagr = fin.patCagrPct ?? 0;
    const patMargin = fin.latestPatMarginPct ?? 0;
    const roa = fin.latestReturnOnAssetsPct ?? 0;

    // Revenue CAGR (up to 7 pts)
    if (revCagr >= 25) finScore += 7;
    else if (revCagr >= 15) finScore += 5;
    else if (revCagr >= 8) finScore += 3;
    else finScore += 1;

    // PAT CAGR (up to 8 pts)
    if (patCagr >= 30) finScore += 8;
    else if (patCagr >= 18) finScore += 6;
    else if (patCagr >= 10) finScore += 4;
    else if (patCagr > 0) finScore += 2;

    // Profitability & Margin Expansion (up to 6 pts)
    if (fin.isConsistentlyProfitable) finScore += 3;
    if (patMargin >= 12) finScore += 2;
    else if (patMargin >= 5) finScore += 1;
    if ((fin.patMarginExpansionBps ?? 0) > 50) finScore += 1;

    // Return on Assets efficiency (up to 4 pts)
    if (roa >= 10) finScore += 4;
    else if (roa >= 6) finScore += 3;
    else if (roa >= 3) finScore += 2;

    finScore = clamp(finScore, 0, 25);
    if (finScore >= 18) {
      finVerdict = 'BULLISH';
      finRationale = `Strong 3Y compounding: Revenue CAGR ${fin.revenueCagrPct ?? 'N/A'}%, PAT CAGR ${fin.patCagrPct ?? 'N/A'}%, PAT Margin ${fin.latestPatMarginPct ?? 'N/A'}%.`;
      keyTakeaways.push(
        `Strong earnings trajectory (Rev CAGR: ${fin.revenueCagrPct ?? 'N/A'}%, PAT CAGR: ${fin.patCagrPct ?? 'N/A'}%)`
      );
    } else if (finScore >= 11) {
      finVerdict = 'NEUTRAL';
      finRationale = `Steady financials: Revenue CAGR ${fin.revenueCagrPct ?? 'N/A'}%, PAT CAGR ${fin.patCagrPct ?? 'N/A'}%.`;
    } else {
      finVerdict = 'BEARISH';
      finRationale = `Sluggish or inconsistent earnings (Rev CAGR ${fin.revenueCagrPct ?? 'N/A'}%, PAT CAGR ${fin.patCagrPct ?? 'N/A'}%).`;
      redFlags.push('Weak historical revenue/profit growth');
    }
  }
  fundamentalBreakdown.push({
    parameter: 'Financial Growth & Margins',
    score: finScore,
    maxScore: 25,
    valueDisplay:
      fin.revenueCagrPct !== null || fin.patCagrPct !== null
        ? `Rev CAGR ${fin.revenueCagrPct ?? '-'}% | PAT CAGR ${fin.patCagrPct ?? '-'}%`
        : 'Pending RHP',
    verdict: finVerdict,
    rationale: finRationale,
  });

  // 3. Issue Structure: Fresh Capital vs OFS Exit (Max 15 pts)
  const freshPct = ipo.issueStructure.freshIssuePct;
  const ofsPct = ipo.issueStructure.ofsPct;
  let structScore = 9;
  let structVerdict: ScoreBreakdownItem['verdict'] = 'NEUTRAL';
  let structRationale = 'Fresh Issue vs OFS split not specified; neutral baseline applied.';

  if (freshPct !== null) {
    if (freshPct >= 75) {
      structScore = 15;
      structVerdict = 'BULLISH';
      structRationale = `${freshPct}% Fresh Issue (${ipo.issueStructure.freshIssueCr ?? '-'} Cr) goes directly into company growth/debt reduction.`;
      keyTakeaways.push(
        `High growth-capital share: ${freshPct}% Fresh Issue (only ${ofsPct ?? (100 - freshPct).toFixed(1)}% OFS)`
      );
    } else if (freshPct >= 50) {
      structScore = 11;
      structVerdict = 'BULLISH';
      structRationale = `Healthy ${freshPct}% Fresh Issue balanced with ${ofsPct ?? (100 - freshPct).toFixed(1)}% OFS.`;
    } else if (freshPct >= 25) {
      structScore = 6;
      structVerdict = 'NEUTRAL';
      structRationale = `Majority OFS (${ofsPct ?? (100 - freshPct).toFixed(1)}%); large portion of proceeds goes to selling shareholders.`;
    } else {
      structScore = 2;
      structVerdict = 'BEARISH';
      structRationale = `Heavy OFS exit (${ofsPct ?? (100 - freshPct).toFixed(1)}% OFS); company retains only ${freshPct}% of IPO proceeds.`;
      redFlags.push(`Heavy promoter/PE exit (${ofsPct ?? (100 - freshPct).toFixed(1)}% Offer For Sale)`);
    }
  }
  fundamentalBreakdown.push({
    parameter: 'Issue Quality (Fresh vs OFS)',
    score: structScore,
    maxScore: 15,
    valueDisplay: freshPct !== null ? `${freshPct}% Fresh / ${ofsPct ?? '-'}% OFS` : 'N/A',
    verdict: structVerdict,
    rationale: structRationale,
  });

  // 4. Institutional Conviction: Anchor Book + QIB Demand (Max 20 pts)
  const hasAnchor = ipo.issueStructure.hasAnchorInvestor;
  const qib = ipo.subscription.qib;
  const retail = ipo.subscription.retail;
  let instScore = 0;

  if (hasAnchor === true) instScore += 8;
  else if (hasAnchor === null) instScore += 4;

  if (qib !== null) {
    if (qib >= 20) instScore += 12;
    else if (qib >= 8) instScore += 10;
    else if (qib >= 2) instScore += 7;
    else if (qib >= 0.8) instScore += 4;
    else instScore += 1;

    // Bonus for QIB > Retail divergence (smart money quietly accumulating while retail sleeps)
    if (retail !== null && qib >= 2 && qib > retail * 1.2) {
      instScore = clamp(instScore + 3, 0, 20);
      keyTakeaways.push(
        `Institutional accumulation detected: QIB (${qib}x) outpacing Retail (${retail}x)`
      );
    }
  } else {
    // Upcoming IPO before bidding starts: rely on Anchor + Issue Scale
    if ((ipo.issueStructure.totalIssueSizeCr ?? 0) >= 500) instScore += 6;
    else instScore += 4;
  }
  instScore = clamp(instScore, 0, 20);
  fundamentalBreakdown.push({
    parameter: 'Smart Money (Anchor + QIB)',
    score: instScore,
    maxScore: 20,
    valueDisplay: `Anchor: ${hasAnchor ? '✅' : 'N/A'} | QIB: ${qib !== null ? `${qib}x` : 'Pre-Open'}`,
    verdict: instScore >= 13 ? 'BULLISH' : instScore >= 8 ? 'NEUTRAL' : 'BEARISH',
    rationale:
      qib !== null
        ? `QIB subscription at ${qib}x with Anchor=${hasAnchor ? 'Yes' : 'N/A'}.`
        : `Pre-open institutional setup (Anchor: ${hasAnchor ? 'Confirmed ✅' : 'Pending'}).`,
  });

  // 5. Allotment Probability Advantage — Beat the Lottery (Max 10 pts)
  let allotmentScore = 7;
  let allotmentVerdict: ScoreBreakdownItem['verdict'] = 'NEUTRAL';
  let allotmentRationale = 'Bidding not yet saturated; high chance of full lot allocation.';

  if (retail !== null && retail > 0) {
    const oddsPct = Math.min(100, (1 / retail) * 100);
    if (retail <= 2.5) {
      allotmentScore = 10;
      allotmentVerdict = 'BULLISH';
      allotmentRationale = `Retail sub is only ${retail}x (~${oddsPct.toFixed(0)}% allotment odds) — rare chance to get allocated without extreme lottery!`;
    } else if (retail <= 6) {
      allotmentScore = 8;
      allotmentVerdict = 'BULLISH';
      allotmentRationale = `Manageable retail sub (${retail}x, ~${oddsPct.toFixed(1)}% odds) gives solid allocation probability.`;
    } else if (retail <= 18) {
      allotmentScore = 5;
      allotmentVerdict = 'NEUTRAL';
      allotmentRationale = `Moderate lottery (${retail}x retail sub, ~${oddsPct.toFixed(1)}% odds).`;
    } else {
      allotmentScore = 3;
      allotmentVerdict = 'BEARISH';
      allotmentRationale = `Crowded retail lottery (${retail}x retail sub, only ~${oddsPct.toFixed(1)}% odds per PAN).`;
    }
  }
  fundamentalBreakdown.push({
    parameter: 'Allotment Odds (Anti-Lottery Edge)',
    score: allotmentScore,
    maxScore: 10,
    valueDisplay:
      retail !== null && retail > 0
        ? `${Math.min(100, (100 / retail)).toFixed(1)}% (Retail ${retail}x)`
        : '100% (Pre-Open/Low Sub)',
    verdict: allotmentVerdict,
    rationale: allotmentRationale,
  });

  // 6. RHP Qualitative Moat & Risk Balance (Max 10 pts)
  const prosCount = ipo.pros.length;
  const consCount = ipo.cons.length;
  let moatScore = 6;
  if (prosCount > 0 || consCount > 0) {
    moatScore = clamp(5 + prosCount * 1.5 - consCount * 1.0, 2, 10);
    const combinedPros = ipo.pros.join(' ').toLowerCase();
    if (combinedPros.includes('order book') || combinedPros.includes('repeat client')) {
      moatScore = clamp(moatScore + 1.5, 2, 10);
      keyTakeaways.push('Strong revenue visibility backed by order book / repeat industrial clients');
    }
    moatScore = Math.round(moatScore);
  }
  fundamentalBreakdown.push({
    parameter: 'RHP Moat vs Risk Factors',
    score: moatScore,
    maxScore: 10,
    valueDisplay: `${prosCount} Strengths / ${consCount} Risks`,
    verdict: moatScore >= 7 ? 'BULLISH' : moatScore >= 5 ? 'NEUTRAL' : 'BEARISH',
    rationale:
      prosCount > 0
        ? ipo.pros[0].slice(0, 140) + (ipo.pros[0].length > 140 ? '...' : '')
        : 'Qualitative RHP summary evaluated.',
  });

  const fundamentalGemScore = Math.round(
    clamp(
      fundamentalBreakdown.reduce((acc, item) => acc + item.score, 0),
      0,
      100
    )
  );

  // ==========================================================================
  // TRACK 2: LISTING-POP MOMENTUM SCORE (Max 100 pts)
  // ==========================================================================

  // 1. Grey Market Premium % (Max 40 pts)
  const gmpPct = ipo.sentiment.gmpPct ?? 0;
  let gmpScore = 0;
  if (gmpPct >= 40) gmpScore = 40;
  else if (gmpPct >= 25) gmpScore = 34;
  else if (gmpPct >= 15) gmpScore = 26;
  else if (gmpPct >= 8) gmpScore = 16;
  else if (gmpPct > 0) gmpScore = 8;
  else gmpScore = 0;

  if (gmpPct >= 20) {
    keyTakeaways.push(
      `Strong Grey Market Premium of +₹${ipo.sentiment.gmpRupees ?? 0} (+${gmpPct}%) signals listing pop`
    );
  }

  momentumBreakdown.push({
    parameter: 'Grey Market Premium (GMP %)',
    score: gmpScore,
    maxScore: 40,
    valueDisplay:
      ipo.sentiment.gmpRupees !== null
        ? `+₹${ipo.sentiment.gmpRupees} (${gmpPct}%)`
        : `${gmpPct}%`,
    verdict: gmpPct >= 15 ? 'BULLISH' : gmpPct >= 5 ? 'NEUTRAL' : 'BEARISH',
    rationale:
      gmpPct >= 15
        ? `Healthy ${gmpPct}% GMP indicates strong grey market demand.`
        : `Low/flat GMP (${gmpPct}%) means listing pop alone is not guaranteed—rely on fundamentals.`,
  });

  // 2. QIB & NII (HNI) Demand Velocity (Max 30 pts)
  const nii = ipo.subscription.nii ?? 0;
  const totalSub = ipo.subscription.total ?? 0;
  let subVelocityScore = 0;
  if ((qib ?? 0) >= 30 || nii >= 50 || totalSub >= 40) subVelocityScore = 30;
  else if ((qib ?? 0) >= 10 || nii >= 20 || totalSub >= 15) subVelocityScore = 24;
  else if ((qib ?? 0) >= 3 || nii >= 5 || totalSub >= 5) subVelocityScore = 16;
  else if (totalSub >= 1) subVelocityScore = 8;
  else subVelocityScore = 2;

  momentumBreakdown.push({
    parameter: 'QIB & HNI Demand Velocity',
    score: subVelocityScore,
    maxScore: 30,
    valueDisplay: `Total: ${ipo.subscription.total ?? '-'}x (QIB: ${qib ?? '-'}x | NII: ${ipo.subscription.nii ?? '-'}x)`,
    verdict: subVelocityScore >= 20 ? 'BULLISH' : subVelocityScore >= 10 ? 'NEUTRAL' : 'BEARISH',
    rationale: `Institutional & HNI oversubscription drives Day-1 unmet institutional buying on NSE/BSE.`,
  });

  // 3. Anchor & Fire Rating Sentiment (Max 15 pts)
  const fireRating = ipo.sentiment.fireRatingCount ?? 0;
  const anchorMomentumScore = clamp((hasAnchor ? 7 : 2) + Math.min(8, fireRating * 2), 0, 15);
  momentumBreakdown.push({
    parameter: 'Anchor & Market Buzz Rating',
    score: anchorMomentumScore,
    maxScore: 15,
    valueDisplay: `${'🔥'.repeat(Math.max(1, fireRating))} (${fireRating}/5)`,
    verdict: anchorMomentumScore >= 11 ? 'BULLISH' : 'NEUTRAL',
    rationale: `Anchor book participation and market demand indicator.`,
  });

  // 4. Downside Cushion from Fundamentals (Max 15 pts)
  const downsideCushionScore = Math.round((peScore + structScore) * (15 / 35));
  momentumBreakdown.push({
    parameter: 'Downside Valuation Cushion',
    score: downsideCushionScore,
    maxScore: 15,
    valueDisplay: `${downsideCushionScore}/15`,
    verdict: downsideCushionScore >= 10 ? 'BULLISH' : 'NEUTRAL',
    rationale: `Protects against discounted listing if market sentiment softens before listing day.`,
  });

  const listingLotteryScore = Math.round(
    clamp(
      momentumBreakdown.reduce((acc, item) => acc + item.score, 0),
      0,
      100
    )
  );

  const lotteryEv = calculateLotteryExpectedValue(ipo, fundamentalGemScore);
  const compositeScore = Math.max(fundamentalGemScore, listingLotteryScore);

  // ==========================================================================
  // CONVICTION TIER & STRATEGY CLASSIFICATION
  // ==========================================================================
  let convictionTier: ConvictionTier = 'AVOID';
  let tierHeadline = '⛔ Skip / Avoid — Weak Risk-Reward';
  let recommendedAction = 'Do not apply. Deploy capital in higher-conviction opportunities.';
  let biddingStrategy = 'Pass on this issue.';

  if (fundamentalGemScore >= 68 && listingLotteryScore >= 65) {
    convictionTier = 'BLOCKBUSTER_LOTTERY_AND_HOLD';
    tierHeadline = '🚀 Blockbuster IPO (High Listing Pop + Strong Fundamentals)';
    recommendedAction =
      'STRONG APPLY — High listing gain potential backed by solid business fundamentals.';
    biddingStrategy =
      lotteryEv.retailAllotmentProbabilityPct < 15
        ? `High-demand lottery (${lotteryEv.retailAllotmentProbabilityPct}% odds/PAN). Apply exactly 1 Retail lot (₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')}) at Cut-Off from every eligible family Demat/PAN to multiply allotment odds. Hold allotted shares for long-term compounding or trail stop-loss on listing day.`
        : `Apply at Cut-Off price. Favorable ${lotteryEv.retailAllotmentProbabilityPct}% allotment probability with both listing pop and 12M fundamental upside (+${lotteryEv.estimated12MonthFundamentalUpsidePct}%).`;
  } else if (
    fundamentalGemScore >= 65 &&
    lotteryEv.retailAllotmentProbabilityPct >= 15
  ) {
    convictionTier = 'HIGH_CONVICTION_GEM';
    tierHeadline = '💎 Under-the-Radar Fundamental Gem (Beat the Lottery!)';
    recommendedAction =
      'APPLY FOR HIGH ALLOTMENT & MEDIUM/LONG-TERM GAIN — Strong fundamentals without retail lottery madness.';
    biddingStrategy = `Allotment probability is ${lotteryEv.retailAllotmentProbabilityPct}% (${lotteryEv.allotmentDifficultyLabel}). Unlike overhyped GMP lotteries where you get 0 shares, you have a high chance of confirmed allocation here. Apply 1-2 lots at Cut-Off or accumulate on listing day if it lists flat; estimated 12M fundamental upside is ~+${lotteryEv.estimated12MonthFundamentalUpsidePct}%.`;
  } else if (fundamentalGemScore >= 65 && lotteryEv.retailAllotmentProbabilityPct < 15) {
    convictionTier = 'HIGH_CONVICTION_GEM';
    tierHeadline = '💎 Fundamental Compounder (Oversubscribed — Multi-PAN + Listing Track)';
    recommendedAction =
      'APPLY (1 Lot per PAN) + TRACK LISTING DAY — Quality business but retail bucket is crowded.';
    biddingStrategy = `Retail lottery odds are ${lotteryEv.retailAllotmentProbabilityPct}% due to oversubscription, even though GMP is modest. Apply 1 Retail lot at Cut-Off AND set a post-listing limit alert near Issue Price (₹${ipo.maxPrice ?? '-'}) to accumulate shares without the lottery bottleneck (Est. 12M upside: +${lotteryEv.estimated12MonthFundamentalUpsidePct}%).`;
  } else if (listingLotteryScore >= 62 && fundamentalGemScore < 65) {
    convictionTier = 'PURE_LISTING_LOTTERY';
    tierHeadline = '🎰 Pure Listing Gain Lottery (Book Profits on Listing Morning)';
    recommendedAction =
      'APPLY FOR LISTING FLIP ONLY — Momentum/GMP is strong, but valuation or OFS structure is stretched.';
    biddingStrategy = `Apply 1 Retail lot (₹${lotteryEv.lotCostRupees.toLocaleString('en-IN')}) across available family PANs strictly for listing day pop (+${lotteryEv.expectedListingGainIfAllottedPct}% est.). Book 100% profits during the 9:45–10:15 AM listing window; do not hold long-term.`;
  } else if (
    (ipo.status === 'UPCOMING' || ipo.status === 'OPEN') &&
    (fundamentalGemScore >= 54 || listingLotteryScore >= 48)
  ) {
    convictionTier = 'WATCHLIST_WAIT_DAY3';
    tierHeadline = '👀 Watchlist — Wait for Final Day (1:30 PM IST) QIB Numbers';
    recommendedAction =
      'WAIT & WATCH — Decent initial setup; verify QIB institutional bidding on Day 3 before applying.';
    biddingStrategy = `Do not lock UPI funds on Day 1. Check QIB subscription at 1:30 PM IST on closing day (${ipo.closeDate ?? 'Day 3'}). Apply only if QIB crosses 3x or if Retail stays under 3x for easy allotment.`;
  }

  return {
    ipo,
    fundamentalGemScore,
    listingLotteryScore,
    compositeScore,
    convictionTier,
    tierHeadline,
    recommendedAction,
    biddingStrategy,
    lotteryEv,
    fundamentalBreakdown,
    momentumBreakdown,
    keyTakeaways: keyTakeaways.slice(0, 5),
    redFlags: redFlags.slice(0, 4),
  };
}
