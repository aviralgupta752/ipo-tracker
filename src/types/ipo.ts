export type IPOSegment = 'MAINBOARD' | 'SME';

export type IPOStatus = 'OPEN' | 'CLOSING_TODAY' | 'UPCOMING' | 'CLOSED' | 'LISTED';

export type ConvictionTier =
  | 'HIGH_CONVICTION_GEM' // High fundamentals + favorable allotment odds (Beat the Lottery!)
  | 'BLOCKBUSTER_LOTTERY_AND_HOLD' // High GMP + Strong fundamentals (Apply from all family PANs + hold/book)
  | 'PURE_LISTING_LOTTERY' // High GMP/Sub, weak/expensive fundamentals (Listing day flip only)
  | 'WATCHLIST_WAIT_DAY3' // Promising setup, wait for Day 3 QIB confirmation at 1:30 PM IST
  | 'AVOID'; // Weak fundamentals, high OFS exit, or poor risk/reward

export interface YearlyFinancialMetric {
  year: string;
  valueCr: number;
}

export interface IPOFinancials {
  revenueHistory: YearlyFinancialMetric[];
  profitHistory: YearlyFinancialMetric[];
  assetsHistory: YearlyFinancialMetric[];
  revenueCagrPct: number | null;
  patCagrPct: number | null;
  latestPatMarginPct: number | null;
  patMarginExpansionBps: number | null;
  latestReturnOnAssetsPct: number | null;
  isConsistentlyProfitable: boolean;
}

export interface IPOSubscription {
  qib: number | null;
  nii: number | null;
  retail: number | null;
  total: number | null;
  updatedAt?: string | null;
}

export interface IPOIssueStructure {
  totalIssueSizeCr: number | null;
  freshIssueCr: number | null;
  freshIssuePct: number | null;
  ofsCr: number | null;
  ofsPct: number | null;
  peRatio: number | null;
  hasAnchorInvestor: boolean | null;
  leadManager: string | null;
  listingExchanges: string | null;
}

export interface IPOMarketSentiment {
  gmpRupees: number | null;
  gmpPct: number | null;
  fireRatingCount: number | null;
  gmpUpdatedOn: string | null;
}

export interface EnrichedIPO {
  id: string;
  symbol: string;
  companyName: string;
  segment: IPOSegment;
  status: IPOStatus;
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  lotSize: number | null;
  minInvestmentRupees: number | null;
  sector: string | null;
  aboutSummary: string | null;
  pros: string[];
  cons: string[];
  financials: IPOFinancials;
  subscription: IPOSubscription;
  issueStructure: IPOIssueStructure;
  sentiment: IPOMarketSentiment;
  links: {
    growwUrl: string | null;
    chittorgarhUrl: string | null;
    investorGainUrl: string | null;
    rhpDocumentUrl: string | null;
  };
}

export interface ScoreBreakdownItem {
  parameter: string;
  score: number;
  maxScore: number;
  valueDisplay: string;
  verdict: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  rationale: string;
}

export interface LotteryExpectedValue {
  lotCostRupees: number;
  retailAllotmentProbabilityPct: number;
  expectedListingGainIfAllottedRupees: number;
  expectedListingGainIfAllottedPct: number;
  probabilityAdjustedEvPerAppRupees: number;
  estimated12MonthFundamentalUpsidePct: number;
  allotmentDifficultyLabel: 'EASY (High Odds)' | 'MODERATE' | 'HARD (Lottery)' | 'EXTREME LOTTERY';
}

export interface EvaluatedIPO {
  ipo: EnrichedIPO;
  fundamentalGemScore: number; // 0-100: Long-term + Beat-the-Lottery fundamental score
  listingLotteryScore: number; // 0-100: Short-term listing gain momentum score
  compositeScore: number; // 0-100: Best strategic score
  convictionTier: ConvictionTier;
  tierHeadline: string;
  recommendedAction: string;
  biddingStrategy: string;
  lotteryEv: LotteryExpectedValue;
  fundamentalBreakdown: ScoreBreakdownItem[];
  momentumBreakdown: ScoreBreakdownItem[];
  keyTakeaways: string[];
  redFlags: string[];
}
