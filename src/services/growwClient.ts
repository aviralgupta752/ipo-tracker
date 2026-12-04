import { IPOFinancials, IPOSubscription, YearlyFinancialMetric } from '../types/ipo.js';

export interface GrowwIPOListItem {
  symbol: string;
  searchId: string;
  companyName: string;
  isin?: string;
  isSme: boolean;
  bidStartTimestamp?: number;
  bidEndTimestamp?: number;
  listingTimestamp?: number;
  issuePrice?: number;
  overallSubscription?: number | null;
  documentUrl?: string;
  logoUrl?: string;
  statusType: 'OPEN' | 'UPCOMING' | 'CLOSED';
  categories?: Array<{
    category: string;
    lotSize?: number;
    minBidQuantity?: number;
    minPrice?: number;
    maxPrice?: number;
  }>;
}

export interface GrowwIPODetail {
  symbol: string;
  searchId: string;
  companyName: string;
  isSme: boolean;
  sector: string | null;
  aboutSummary: string | null;
  pros: string[];
  cons: string[];
  lotSize: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  issueSizeCr: number | null;
  startDate: string | null;
  endDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  documentUrl: string | null;
  financials: IPOFinancials;
  subscription: IPOSubscription;
}

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/html, */*',
};

function computeCagrPct(series: YearlyFinancialMetric[]): number | null {
  if (series.length < 2) return null;
  const sorted = [...series].sort((a, b) => a.year.localeCompare(b.year));
  const first = sorted[0].valueCr;
  const last = sorted[sorted.length - 1].valueCr;
  const periods = sorted.length - 1;
  if (first <= 0 || last <= 0 || periods <= 0) return null;
  const cagr = (Math.pow(last / first, 1 / periods) - 1) * 100;
  return Number(cagr.toFixed(2));
}

export function parseGrowwFinancials(
  rawFinancials: Array<{ title?: string; yearly?: Record<string, number> }> | undefined | null
): IPOFinancials {
  const revenueHistory: YearlyFinancialMetric[] = [];
  const profitHistory: YearlyFinancialMetric[] = [];
  const assetsHistory: YearlyFinancialMetric[] = [];

  if (Array.isArray(rawFinancials)) {
    for (const item of rawFinancials) {
      const title = (item.title || '').toLowerCase();
      const yearly = item.yearly || {};
      const entries: YearlyFinancialMetric[] = Object.entries(yearly)
        .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
        .map(([year, valueCr]) => ({ year, valueCr }))
        .sort((a, b) => a.year.localeCompare(b.year));

      if (title.includes('revenue')) {
        revenueHistory.push(...entries);
      } else if (title.includes('profit')) {
        profitHistory.push(...entries);
      } else if (title.includes('asset')) {
        assetsHistory.push(...entries);
      }
    }
  }

  const revenueCagrPct = computeCagrPct(revenueHistory);
  const patCagrPct = computeCagrPct(profitHistory);

  let latestPatMarginPct: number | null = null;
  let patMarginExpansionBps: number | null = null;

  if (revenueHistory.length > 0 && profitHistory.length > 0) {
    const revByYear = new Map(revenueHistory.map((r) => [r.year, r.valueCr]));
    const margins: Array<{ year: string; marginPct: number }> = [];
    for (const p of profitHistory) {
      const rev = revByYear.get(p.year);
      if (rev && rev > 0) {
        margins.push({ year: p.year, marginPct: (p.valueCr / rev) * 100 });
      }
    }
    if (margins.length > 0) {
      latestPatMarginPct = Number(margins[margins.length - 1].marginPct.toFixed(2));
      if (margins.length >= 2) {
        const diffPct = margins[margins.length - 1].marginPct - margins[0].marginPct;
        patMarginExpansionBps = Math.round(diffPct * 100);
      }
    }
  }

  let latestReturnOnAssetsPct: number | null = null;
  if (profitHistory.length > 0 && assetsHistory.length > 0) {
    const latestProfit = profitHistory[profitHistory.length - 1];
    const matchingAsset =
      assetsHistory.find((a) => a.year === latestProfit.year) ||
      assetsHistory[assetsHistory.length - 1];
    if (matchingAsset && matchingAsset.valueCr > 0) {
      latestReturnOnAssetsPct = Number(
        ((latestProfit.valueCr / matchingAsset.valueCr) * 100).toFixed(2)
      );
    }
  }

  const isConsistentlyProfitable =
    profitHistory.length >= 2 && profitHistory.every((p) => p.valueCr > 0);

  return {
    revenueHistory,
    profitHistory,
    assetsHistory,
    revenueCagrPct,
    patCagrPct,
    latestPatMarginPct,
    patMarginExpansionBps,
    latestReturnOnAssetsPct,
    isConsistentlyProfitable,
  };
}

export async function fetchGrowwIPOLists(): Promise<GrowwIPOListItem[]> {
  const endpoints: Array<{ url: string; statusType: 'OPEN' | 'UPCOMING' | 'CLOSED' }> = [
    { url: 'https://groww.in/v1/api/primaries/v1/ipo/open', statusType: 'OPEN' },
    { url: 'https://groww.in/v1/api/primaries/v1/ipo/upcoming', statusType: 'UPCOMING' },
    { url: 'https://groww.in/v1/api/primaries/v1/ipo/closed', statusType: 'CLOSED' },
  ];

  const results: GrowwIPOListItem[] = [];

  await Promise.all(
    endpoints.map(async ({ url, statusType }) => {
      try {
        const res = await fetch(url, {
          headers: DEFAULT_HEADERS,
          signal: AbortSignal.timeout(12_000),
        });
        if (!res.ok) return;
        const json = (await res.json()) as { ipoList?: Array<Record<string, unknown>> };
        const list = Array.isArray(json.ipoList) ? json.ipoList : [];
        // For CLOSED, only keep the 5 most recent to avoid stale historical noise
        const sliced = statusType === 'CLOSED' ? list.slice(0, 5) : list;
        for (const item of sliced) {
          if (typeof item.searchId === 'string' && typeof item.companyName === 'string') {
            results.push({
              symbol: String(item.symbol || ''),
              searchId: item.searchId,
              companyName: item.companyName,
              isin: typeof item.isin === 'string' ? item.isin : undefined,
              isSme: Boolean(item.isSme),
              bidStartTimestamp:
                typeof item.bidStartTimestamp === 'number' ? item.bidStartTimestamp : undefined,
              bidEndTimestamp:
                typeof item.bidEndTimestamp === 'number' ? item.bidEndTimestamp : undefined,
              listingTimestamp:
                typeof item.listingTimestamp === 'number' ? item.listingTimestamp : undefined,
              issuePrice: typeof item.issuePrice === 'number' ? item.issuePrice : undefined,
              overallSubscription:
                typeof item.overallSubscription === 'number' ? item.overallSubscription : null,
              documentUrl: typeof item.documentUrl === 'string' ? item.documentUrl : undefined,
              logoUrl: typeof item.logoUrl === 'string' ? item.logoUrl : undefined,
              statusType,
              categories: Array.isArray(item.categories)
                ? (item.categories as GrowwIPOListItem['categories'])
                : undefined,
            });
          }
        }
      } catch {
        // Non-fatal: continue with other endpoints
      }
    })
  );

  return results;
}

export async function fetchGrowwIPODetail(searchId: string): Promise<GrowwIPODetail | null> {
  // Validate searchId format (alphanumeric + hyphens only)
  if (!/^[a-z0-9-]+$/i.test(searchId)) {
    return null;
  }

  try {
    const url = `https://groww.in/ipo/${encodeURIComponent(searchId)}`;
    const res = await fetch(url, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const match = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    if (!match) return null;

    const nextData = JSON.parse(match[1]);
    const d = nextData?.props?.pageProps?.ipoData;
    if (!d) return null;

    const financials = parseGrowwFinancials(d.financials);

    const subscription: IPOSubscription = {
      qib: null,
      nii: null,
      retail: null,
      total: null,
      updatedAt: d.subscriptionUpdatedAt || null,
    };

    if (Array.isArray(d.subscriptionRates)) {
      for (const sr of d.subscriptionRates) {
        const cat = String(sr.category || '').toUpperCase();
        const rate =
          typeof sr.subscriptionRate === 'number' && Number.isFinite(sr.subscriptionRate)
            ? Number(sr.subscriptionRate.toFixed(2))
            : null;
        if (cat === 'QIB') subscription.qib = rate;
        else if (cat === 'NII' || cat === 'HNI') subscription.nii = rate;
        else if (cat === 'RETAIL' || cat === 'IND' || cat === 'RII') subscription.retail = rate;
        else if (cat === 'TOTAL') subscription.total = rate;
      }
    }

    const issueSizeCr =
      typeof d.issueSize === 'number' && d.issueSize > 0
        ? Number((d.issueSize / 1e7).toFixed(2))
        : null;

    return {
      symbol: String(d.symbol || ''),
      searchId,
      companyName: String(d.companyName || d.companyShortName || ''),
      isSme: Boolean(d.isSme),
      sector: typeof d.sector === 'string' ? d.sector : null,
      aboutSummary:
        typeof d.aboutCompany?.aboutCompany === 'string' ? d.aboutCompany.aboutCompany : null,
      pros: Array.isArray(d.pros) ? d.pros.filter((p: unknown) => typeof p === 'string') : [],
      cons: Array.isArray(d.cons) ? d.cons.filter((c: unknown) => typeof c === 'string') : [],
      lotSize: typeof d.lotSize === 'number' ? d.lotSize : null,
      minPrice: typeof d.minPrice === 'number' ? d.minPrice : null,
      maxPrice: typeof d.maxPrice === 'number' ? d.maxPrice : null,
      issueSizeCr,
      startDate: typeof d.startDate === 'string' ? d.startDate : null,
      endDate: typeof d.endDate === 'string' ? d.endDate : null,
      allotmentDate: typeof d.allotmentDate === 'string' ? d.allotmentDate : null,
      listingDate: typeof d.listingDate === 'string' ? d.listingDate : null,
      documentUrl: typeof d.documentUrl === 'string' ? d.documentUrl : null,
      financials,
      subscription,
    };
  } catch {
    return null;
  }
}
