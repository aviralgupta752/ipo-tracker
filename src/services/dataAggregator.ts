import { EnrichedIPO, IPOSegment, IPOStatus } from '../types/ipo.js';
import {
  fetchChittorgarhMainboardIPOs,
  ChittorgarhIPORecord,
} from './chittorgarhClient.js';
import {
  fetchGrowwIPODetail,
  fetchGrowwIPOLists,
  GrowwIPODetail,
  GrowwIPOListItem,
} from './growwClient.js';
import {
  fetchInvestorGainGMPData,
  InvestorGainGMPRecord,
} from './investorGainClient.js';
import { istDateString } from '../utils/date.js';

export function normalizeCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(india|limited|ltd|pvt|private|ipo|company|corp|corporation|inc)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function isFuzzyCompanyMatch(nameA: string, nameB: string): boolean {
  const normA = normalizeCompanyName(nameA);
  const normB = normalizeCompanyName(nameB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  if (normA.length >= 6 && normB.length >= 6) {
    if (normA.includes(normB) || normB.includes(normA)) return true;
    const prefixLen = Math.min(8, normA.length, normB.length);
    if (normA.slice(0, prefixLen) === normB.slice(0, prefixLen)) return true;
  }
  return false;
}

function resolveIPOStatus(
  rawStatus: 'OPEN' | 'UPCOMING' | 'CLOSED',
  igFlag: string | undefined,
  openDate: string | null,
  closeDate: string | null,
  todayStr: string
): IPOStatus {
  if (igFlag === 'CT') return 'CLOSING_TODAY';
  if (igFlag === 'L' || igFlag === 'LP' || igFlag === 'LN') return 'LISTED';

  if (closeDate && closeDate === todayStr && rawStatus === 'OPEN') {
    return 'CLOSING_TODAY';
  }
  if (rawStatus === 'OPEN') return 'OPEN';
  if (rawStatus === 'UPCOMING') {
    if (openDate && closeDate && openDate <= todayStr && closeDate >= todayStr) {
      return closeDate === todayStr ? 'CLOSING_TODAY' : 'OPEN';
    }
    return 'UPCOMING';
  }
  return 'CLOSED';
}

export async function fetchAllEnrichedIPOs(
  segmentFilter: 'MAINBOARD' | 'ALL' = 'MAINBOARD'
): Promise<EnrichedIPO[]> {
  const todayStr = istDateString();

  const [growwList, chittorgarhList, igList] = await Promise.all([
    fetchGrowwIPOLists(),
    fetchChittorgarhMainboardIPOs(),
    fetchInvestorGainGMPData(),
  ]);

  const filteredGrowwList = growwList.filter((item) =>
    segmentFilter === 'MAINBOARD' ? !item.isSme : true
  );

  const detailsMap = new Map<string, GrowwIPODetail>();
  await Promise.all(
    filteredGrowwList.map(async (item) => {
      const detail = await fetchGrowwIPODetail(item.searchId);
      if (detail) {
        detailsMap.set(item.searchId, detail);
      }
    })
  );

  const matchedChittorgarh = new Set<string>();
  const matchedIg = new Set<string>();
  const enrichedList: EnrichedIPO[] = [];

  for (const item of filteredGrowwList) {
    const detail = detailsMap.get(item.searchId);
    const chMatch: ChittorgarhIPORecord | undefined = chittorgarhList.find((c) =>
      isFuzzyCompanyMatch(item.companyName, c.companyName)
    );
    if (chMatch) matchedChittorgarh.add(chMatch.companyName);

    const igMatch: InvestorGainGMPRecord | undefined = igList.find((g) =>
      isFuzzyCompanyMatch(item.companyName, g.ipoName)
    );
    if (igMatch) matchedIg.add(igMatch.ipoName);

    const regCat = item.categories?.find((c) => c.category === 'IND') || item.categories?.[0];
    const minPrice = detail?.minPrice ?? regCat?.minPrice ?? igMatch?.priceRupees ?? null;
    const maxPrice =
      detail?.maxPrice ?? regCat?.maxPrice ?? item.issuePrice ?? igMatch?.priceRupees ?? null;
    const lotSize = detail?.lotSize ?? regCat?.lotSize ?? igMatch?.lotSize ?? null;
    const minInvestmentRupees =
      lotSize && maxPrice ? Math.round(lotSize * maxPrice) : null;

    const openDate =
      detail?.startDate ??
      chMatch?.openDate ??
      igMatch?.openDate ??
      (item.bidStartTimestamp
        ? new Date(item.bidStartTimestamp).toISOString().slice(0, 10)
        : null);
    const closeDate =
      detail?.endDate ??
      chMatch?.closeDate ??
      igMatch?.closeDate ??
      (item.bidEndTimestamp
        ? new Date(item.bidEndTimestamp).toISOString().slice(0, 10)
        : null);

    const status = resolveIPOStatus(
      item.statusType,
      igMatch?.statusFlag,
      openDate,
      closeDate,
      todayStr
    );

    // Skip unscheduled DRHP placeholders (UPCOMING with no openDate, no closeDate, and no price band)
    if (status === 'UPCOMING' && !openDate && !closeDate && !maxPrice) {
      continue;
    }

    const totalSubFromIg = igMatch?.subscriptionText
      ? Number(igMatch.subscriptionText.replace(/[^0-9.]/g, '')) || null
      : null;

    const totalIssueSizeCr =
      chMatch?.totalIssueCr ?? detail?.issueSizeCr ?? igMatch?.issueSizeCr ?? null;

    enrichedList.push({
      id: item.searchId,
      symbol: detail?.symbol || item.symbol || normalizeCompanyName(item.companyName).toUpperCase(),
      companyName: detail?.companyName || item.companyName,
      segment: item.isSme ? 'SME' : 'MAINBOARD',
      status,
      openDate,
      closeDate,
      allotmentDate: detail?.allotmentDate ?? igMatch?.allotmentDate ?? null,
      listingDate:
        detail?.listingDate ??
        chMatch?.listingDate ??
        igMatch?.listingDate ??
        (item.listingTimestamp
          ? new Date(item.listingTimestamp).toISOString().slice(0, 10)
          : null),
      minPrice,
      maxPrice,
      lotSize,
      minInvestmentRupees,
      sector: detail?.sector ?? null,
      aboutSummary: detail?.aboutSummary ?? null,
      pros: detail?.pros ?? [],
      cons: detail?.cons ?? [],
      financials: detail?.financials ?? {
        revenueHistory: [],
        profitHistory: [],
        assetsHistory: [],
        revenueCagrPct: null,
        patCagrPct: null,
        latestPatMarginPct: null,
        patMarginExpansionBps: null,
        latestReturnOnAssetsPct: null,
        isConsistentlyProfitable: false,
      },
      subscription: {
        qib: detail?.subscription.qib ?? null,
        nii: detail?.subscription.nii ?? null,
        retail: detail?.subscription.retail ?? null,
        total:
          detail?.subscription.total ?? item.overallSubscription ?? totalSubFromIg ?? null,
        updatedAt: detail?.subscription.updatedAt ?? igMatch?.updatedOn ?? null,
      },
      issueStructure: {
        totalIssueSizeCr,
        freshIssueCr: chMatch?.freshCapitalCr ?? null,
        freshIssuePct: chMatch?.freshCapitalPct ?? null,
        ofsCr: chMatch?.ofsCr ?? null,
        ofsPct: chMatch?.ofsPct ?? null,
        peRatio: igMatch?.peRatio ?? null,
        hasAnchorInvestor: igMatch?.hasAnchor ?? null,
        leadManager: chMatch?.leadManager ?? null,
        listingExchanges: chMatch?.listingAt ?? 'BSE, NSE',
      },
      sentiment: {
        gmpRupees: igMatch?.gmpRupees ?? null,
        gmpPct: igMatch?.gmpPct ?? null,
        fireRatingCount: igMatch?.fireRatingCount ?? null,
        gmpUpdatedOn: igMatch?.updatedOn ?? null,
      },
      links: {
        growwUrl: `https://groww.in/ipo/${item.searchId}`,
        chittorgarhUrl: chMatch?.chittorgarhUrl ?? null,
        investorGainUrl: igMatch?.investorGainUrl ?? null,
        rhpDocumentUrl: detail?.documentUrl ?? item.documentUrl ?? null,
      },
    });
  }

  // Also include active/upcoming IPOs from InvestorGain + Chittorgarh not yet listed in Groww's open/upcoming feed
  for (const ig of igList) {
    if (matchedIg.has(ig.ipoName)) continue;
    const isSme = ig.category === 'SME';
    if (segmentFilter === 'MAINBOARD' && isSme) continue;
    if (!['U', 'O', 'CT'].includes(ig.statusFlag)) continue;

    const chMatch = chittorgarhList.find((c) => isFuzzyCompanyMatch(ig.ipoName, c.companyName));
    if (chMatch) matchedChittorgarh.add(chMatch.companyName);

    const slug =
      chMatch?.folderSlug ||
      normalizeCompanyName(ig.ipoName) + '-ipo';

    // Try fetching Groww detail page by slug in case Groww already has a page for it
    const detail = await fetchGrowwIPODetail(slug);

    const segment: IPOSegment = isSme ? 'SME' : 'MAINBOARD';
    const status: IPOStatus =
      ig.statusFlag === 'CT'
        ? 'CLOSING_TODAY'
        : ig.statusFlag === 'O'
          ? 'OPEN'
          : 'UPCOMING';

    const maxPrice = detail?.maxPrice ?? ig.priceRupees ?? null;
    const lotSize = detail?.lotSize ?? ig.lotSize ?? null;
    const minInvestmentRupees =
      lotSize && maxPrice ? Math.round(lotSize * maxPrice) : null;
    const totalSubFromIg = ig.subscriptionText
      ? Number(ig.subscriptionText.replace(/[^0-9.]/g, '')) || null
      : null;

    enrichedList.push({
      id: slug,
      symbol: detail?.symbol || normalizeCompanyName(ig.ipoName).toUpperCase().slice(0, 10),
      companyName: detail?.companyName || chMatch?.companyName || ig.ipoName,
      segment,
      status,
      openDate: detail?.startDate ?? chMatch?.openDate ?? ig.openDate,
      closeDate: detail?.endDate ?? chMatch?.closeDate ?? ig.closeDate,
      allotmentDate: detail?.allotmentDate ?? ig.allotmentDate,
      listingDate: detail?.listingDate ?? chMatch?.listingDate ?? ig.listingDate,
      minPrice: detail?.minPrice ?? ig.priceRupees,
      maxPrice,
      lotSize,
      minInvestmentRupees,
      sector: detail?.sector ?? null,
      aboutSummary: detail?.aboutSummary ?? null,
      pros: detail?.pros ?? [],
      cons: detail?.cons ?? [],
      financials: detail?.financials ?? {
        revenueHistory: [],
        profitHistory: [],
        assetsHistory: [],
        revenueCagrPct: null,
        patCagrPct: null,
        latestPatMarginPct: null,
        patMarginExpansionBps: null,
        latestReturnOnAssetsPct: null,
        isConsistentlyProfitable: false,
      },
      subscription: {
        qib: detail?.subscription.qib ?? null,
        nii: detail?.subscription.nii ?? null,
        retail: detail?.subscription.retail ?? null,
        total: detail?.subscription.total ?? totalSubFromIg,
        updatedAt: detail?.subscription.updatedAt ?? ig.updatedOn,
      },
      issueStructure: {
        totalIssueSizeCr: chMatch?.totalIssueCr ?? detail?.issueSizeCr ?? ig.issueSizeCr,
        freshIssueCr: chMatch?.freshCapitalCr ?? null,
        freshIssuePct: chMatch?.freshCapitalPct ?? null,
        ofsCr: chMatch?.ofsCr ?? null,
        ofsPct: chMatch?.ofsPct ?? null,
        peRatio: ig.peRatio,
        hasAnchorInvestor: ig.hasAnchor,
        leadManager: chMatch?.leadManager ?? null,
        listingExchanges: chMatch?.listingAt ?? 'BSE, NSE',
      },
      sentiment: {
        gmpRupees: ig.gmpRupees,
        gmpPct: ig.gmpPct,
        fireRatingCount: ig.fireRatingCount,
        gmpUpdatedOn: ig.updatedOn,
      },
      links: {
        growwUrl: detail ? `https://groww.in/ipo/${slug}` : null,
        chittorgarhUrl: chMatch?.chittorgarhUrl ?? null,
        investorGainUrl: ig.investorGainUrl,
        rhpDocumentUrl: detail?.documentUrl ?? null,
      },
    });
  }

  return enrichedList;
}
