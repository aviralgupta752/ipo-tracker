export interface InvestorGainGMPRecord {
  ipoName: string;
  category: 'IPO' | 'SME';
  statusFlag: string; // 'U' (Upcoming), 'O' (Open), 'CT' (Closing Today), 'C' (Closed), 'L' (Listed)
  gmpRupees: number | null;
  gmpPct: number | null;
  peRatio: number | null;
  hasAnchor: boolean | null;
  fireRatingCount: number | null;
  priceRupees: number | null;
  issueSizeCr: number | null;
  lotSize: number | null;
  subscriptionText: string | null;
  openDate: string | null;
  closeDate: string | null;
  allotmentDate: string | null;
  listingDate: string | null;
  updatedOn: string | null;
  investorGainUrl: string | null;
}

function parseNumeric(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return null;
  const cleaned = val.replace(/&#8377;/g, '').replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '--') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractGmpRupees(rawGmpHtml: unknown, maxGmpFallback: unknown): number | null {
  if (typeof rawGmpHtml === 'string') {
    const boldMatch = rawGmpHtml.match(/<b>\s*([+-]?\d+(?:\.\d+)?)\s*<\/b>/i);
    if (boldMatch) {
      const n = Number(boldMatch[1]);
      if (Number.isFinite(n)) return n;
    }
  }
  return parseNumeric(maxGmpFallback);
}

function countFireEmojis(rawRatingHtml: unknown): number | null {
  if (typeof rawRatingHtml !== 'string') return null;
  const matches = rawRatingHtml.match(/&#128293;|🔥/g);
  return matches ? matches.length : 0;
}

function stripTags(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/&#8377;/g, '₹').trim();
}

export async function fetchInvestorGainGMPData(): Promise<InvestorGainGMPRecord[]> {
  const url = 'https://www.investorgain.com/report/live-ipo-gmp/331/';

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) return [];
    const html = await res.text();

    // Extract reportTableData array from Next.js flight payload
    const marker = '\\"reportTableData\\":[';
    const startIdx = html.indexOf(marker);
    if (startIdx === -1) return [];

    const arrayStart = startIdx + marker.length - 1;
    let depth = 0;
    let endIdx = -1;
    for (let i = arrayStart; i < html.length; i++) {
      const ch = html[i];
      const prev = i > 0 ? html[i - 1] : '';
      if (ch === '[' && prev !== '\\') depth++;
      else if (ch === ']' && prev !== '\\') {
        depth--;
        if (depth === 0) {
          endIdx = i + 1;
          break;
        }
      }
    }

    if (endIdx === -1) return [];

    const escapedJsonSlice = html.slice(arrayStart, endIdx);
    // Unescape the stringified Next.js flight chunk safely
    const unescaped = JSON.parse(`"${escapedJsonSlice.replace(/^"|"$/g, '')}"`);
    const rows = JSON.parse(unescaped) as Array<Record<string, unknown>>;

    return rows.map((row) => {
      const categoryRaw = String(row['~IPO_Category'] || row['~ipo_category1'] || 'IPO').toUpperCase();
      const category: 'IPO' | 'SME' = categoryRaw.includes('SME') ? 'SME' : 'IPO';
      const statusFlag = String(row['~ipo_status1'] || '').toUpperCase();
      const gmpRupees = extractGmpRupees(row['GMP'], row['~max_gmp1']);
      const gmpPct = parseNumeric(row['~gmp_percent_calc']);
      const peRatio = parseNumeric(row['~P/E']);
      const anchorRaw = String(row['Anchor'] || '');
      const hasAnchor = anchorRaw.includes('✅')
        ? true
        : anchorRaw.includes('❌')
          ? false
          : null;
      const fireRatingCount = countFireEmojis(row['&#128293;Rating']);
      const folderPath = String(row['~urlrewrite_folder_name'] || '');

      return {
        ipoName: String(row['~ipo_name'] || stripTags(row['Name']) || '').trim(),
        category,
        statusFlag,
        gmpRupees,
        gmpPct,
        peRatio,
        hasAnchor,
        fireRatingCount,
        priceRupees: parseNumeric(row['Price (₹)']),
        issueSizeCr: parseNumeric(row['IPO Size']),
        lotSize: parseNumeric(row['Lot']),
        subscriptionText:
          typeof row['Sub'] === 'string' && row['Sub'] !== '-' ? stripTags(row['Sub']) : null,
        openDate: row['~Srt_Open'] ? String(row['~Srt_Open']) : null,
        closeDate: row['~Srt_Close'] ? String(row['~Srt_Close']) : null,
        allotmentDate: row['~Srt_BoA_Dt'] ? String(row['~Srt_BoA_Dt']) : null,
        listingDate: row['~Str_Listing'] ? String(row['~Str_Listing']) : null,
        updatedOn: stripTags(row['Updated-On']) || null,
        investorGainUrl: folderPath ? `https://www.investorgain.com${folderPath}` : null,
      };
    });
  } catch {
    return [];
  }
}
