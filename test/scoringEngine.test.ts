import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateIPO } from '../src/analyzer/scoringEngine.js';
import { buildSlackBlocksForIPO } from '../src/notifiers/slackNotifier.js';
import { parseGrowwFinancials } from '../src/services/growwClient.js';
import { EnrichedIPO } from '../src/types/ipo.js';

function createMockIPO(overrides?: Partial<EnrichedIPO>): EnrichedIPO {
  return {
    id: 'veritas-finance-ipo',
    symbol: 'VERITAS',
    companyName: 'Veritas Finance Ltd',
    segment: 'MAINBOARD',
    status: 'OPEN',
    openDate: '2026-12-09',
    closeDate: '2026-12-11',
    allotmentDate: '2026-12-14',
    listingDate: '2026-12-16',
    minPrice: 333,
    maxPrice: 351,
    lotSize: 42,
    minInvestmentRupees: 14742,
    sector: 'Financial Services',
    aboutSummary: 'MSME focused NBFC with diversified branch network.',
    pros: [
      'Strong MSME loan book with repeat client base and robust asset quality',
      'Consistent revenue and PAT expansion across 3 fiscal years',
      'Well-capitalized balance sheet',
    ],
    cons: ['Regional concentration in South and East India'],
    financials: {
      revenueHistory: [
        { year: '2024', valueCr: 400 },
        { year: '2025', valueCr: 520 },
        { year: '2026', valueCr: 680 },
      ],
      profitHistory: [
        { year: '2024', valueCr: 80 },
        { year: '2025', valueCr: 112 },
        { year: '2026', valueCr: 158 },
      ],
      assetsHistory: [
        { year: '2024', valueCr: 1100 },
        { year: '2025', valueCr: 1350 },
        { year: '2026', valueCr: 1550 },
      ],
      revenueCagrPct: 30.38,
      patCagrPct: 40.53,
      latestPatMarginPct: 23.24,
      patMarginExpansionBps: 324,
      latestReturnOnAssetsPct: 10.19,
      isConsistentlyProfitable: true,
    },
    subscription: {
      qib: 4.5,
      nii: 3.1,
      retail: 1.6,
      total: 2.8,
      updatedAt: '2026-12-10',
    },
    issueStructure: {
      totalIssueSizeCr: 1183.57,
      freshIssueCr: 900,
      freshIssuePct: 76.04,
      ofsCr: 283.57,
      ofsPct: 23.96,
      peRatio: 13.95,
      hasAnchorInvestor: true,
      leadManager: 'ICICI Securities',
      listingExchanges: 'BSE, NSE',
    },
    sentiment: {
      gmpRupees: 18,
      gmpPct: 5.13,
      fireRatingCount: 3,
      gmpUpdatedOn: '4-Dec 12:56',
    },
    links: {
      growwUrl: 'https://groww.in/ipo/veritas-finance-ipo',
      chittorgarhUrl: 'https://www.chittorgarh.com/ipo/veritas-finance-ipo/2006/',
      investorGainUrl: 'https://www.investorgain.com/gmp/veritas-finance-ipo/1614/',
      rhpDocumentUrl: null,
    },
    ...overrides,
  };
}

test('identifies an under-the-radar Fundamental Gem with high allotment odds despite modest GMP', () => {
  const ipo = createMockIPO();
  const result = evaluateIPO(ipo);

  assert.equal(result.convictionTier, 'HIGH_CONVICTION_GEM');
  assert.ok(result.fundamentalGemScore >= 75, `Expected high gem score, got ${result.fundamentalGemScore}`);
  assert.equal(result.lotteryEv.retailAllotmentProbabilityPct, 62.5);
  assert.equal(result.lotteryEv.allotmentDifficultyLabel, 'EASY (High Odds)');
  assert.ok(result.lotteryEv.estimated12MonthFundamentalUpsidePct >= 30);
});

test('identifies a Pure Listing Lottery when GMP & Subscription are sky-high but fundamentals/valuation are weak', () => {
  const hypedIpo = createMockIPO({
    issueStructure: {
      totalIssueSizeCr: 500,
      freshIssueCr: 50,
      freshIssuePct: 10,
      ofsCr: 450,
      ofsPct: 90,
      peRatio: 68,
      hasAnchorInvestor: true,
      leadManager: 'Axis Capital',
      listingExchanges: 'BSE, NSE',
    },
    financials: {
      revenueHistory: [
        { year: '2024', valueCr: 200 },
        { year: '2026', valueCr: 210 },
      ],
      profitHistory: [
        { year: '2024', valueCr: 10 },
        { year: '2026', valueCr: 9 },
      ],
      assetsHistory: [],
      revenueCagrPct: 2.4,
      patCagrPct: -5.1,
      latestPatMarginPct: 4.2,
      patMarginExpansionBps: -80,
      latestReturnOnAssetsPct: 2.1,
      isConsistentlyProfitable: false,
    },
    subscription: {
      qib: 85,
      nii: 140,
      retail: 65,
      total: 92,
      updatedAt: '2026-12-04',
    },
    sentiment: {
      gmpRupees: 150,
      gmpPct: 42.7,
      fireRatingCount: 5,
      gmpUpdatedOn: '4-Dec',
    },
  });

  const result = evaluateIPO(hypedIpo);
  assert.equal(result.convictionTier, 'PURE_LISTING_LOTTERY');
  assert.ok(result.listingLotteryScore >= 75);
  assert.ok(result.fundamentalGemScore < 55);
  assert.equal(result.lotteryEv.retailAllotmentProbabilityPct, 1.54);
  assert.equal(result.lotteryEv.allotmentDifficultyLabel, 'EXTREME LOTTERY');
});

test('parseGrowwFinancials computes Revenue CAGR, PAT CAGR, and PAT Margin accurately', () => {
  const parsed = parseGrowwFinancials([
    { title: 'Revenue', yearly: { '2024': 389.86, '2025': 475.03, '2026': 561.89 } },
    { title: 'Total Assets', yearly: { '2024': 240.81, '2025': 293.52, '2026': 342.19 } },
    { title: 'Profit', yearly: { '2024': 14.83, '2025': 18.21, '2026': 25.9 } },
  ]);

  assert.equal(parsed.isConsistentlyProfitable, true);
  assert.ok(parsed.revenueCagrPct !== null && parsed.revenueCagrPct > 19 && parsed.revenueCagrPct < 21);
  assert.ok(parsed.patCagrPct !== null && parsed.patCagrPct > 31 && parsed.patCagrPct < 33);
  assert.ok(parsed.latestPatMarginPct !== null && parsed.latestPatMarginPct > 4.5);
});

test('buildSlackBlocksForIPO formats valid Slack Block Kit blocks with mention', () => {
  const evaluated = evaluateIPO(createMockIPO());
  const blocks = buildSlackBlocksForIPO(evaluated, 'U0123456789');
  assert.ok(Array.isArray(blocks) && blocks.length >= 4);
  const serialized = JSON.stringify(blocks);
  assert.ok(serialized.includes('<@U0123456789>'));
  assert.ok(serialized.includes('Veritas Finance Ltd'));
});
