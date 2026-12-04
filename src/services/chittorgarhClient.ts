export interface ChittorgarhIPORecord {
  companyName: string;
  folderSlug: string;
  issueCategory: string;
  openDate: string | null;
  closeDate: string | null;
  listingDate: string | null;
  totalIssueCr: number | null;
  freshCapitalCr: number | null;
  freshCapitalPct: number | null;
  ofsCr: number | null;
  ofsPct: number | null;
  leadManager: string | null;
  listingAt: string | null;
  chittorgarhUrl: string | null;
}

function stripHtml(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();
}

function parseNum(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^0-9.-]/g, '');
  if (!cleaned) return null;
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : null;
}

function getIndianFinancialYearParams(now = new Date()): {
  month: number;
  year: number;
  fyString: string;
} {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  if (month >= 4) {
    const nextYrShort = String((year + 1) % 100).padStart(2, '0');
    return { month, year, fyString: `${year}-${nextYrShort}` };
  }
  const prevYear = year - 1;
  const currYrShort = String(year % 100).padStart(2, '0');
  return { month, year, fyString: `${prevYear}-${currYrShort}` };
}

export async function fetchChittorgarhMainboardIPOs(): Promise<ChittorgarhIPORecord[]> {
  const { month, year, fyString } = getIndianFinancialYearParams();
  const url = `https://webnodejs.chittorgarh.com/cloud/report/data-read/82/1/${month}/${year}/${fyString}/0/mainboard/0?search=`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json',
        Origin: 'https://www.chittorgarh.com',
        Referer: 'https://www.chittorgarh.com/',
      },
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) return [];
    const data = (await res.json()) as { reportTableData?: Array<Record<string, unknown>> };
    const rows = Array.isArray(data.reportTableData) ? data.reportTableData : [];

    return rows.map((row) => {
      const companyRaw = String(row['Company'] || '');
      const hrefMatch = companyRaw.match(/href="([^"]+)"/);
      const chittorgarhUrl = hrefMatch ? hrefMatch[1] : null;
      const companyName = stripHtml(row['~IPO'] || companyRaw).replace(/\s+IPO$/i, '').trim();
      const folderSlug = String(row['~URLRewrite_Folder_Name'] || '');

      return {
        companyName,
        folderSlug,
        issueCategory: String(row['Issue Category'] || 'Mainboard'),
        openDate: row['~Issue_Open_Date']
          ? String(row['~Issue_Open_Date']).slice(0, 10)
          : null,
        closeDate: row['~IssueCloseDate']
          ? String(row['~IssueCloseDate']).slice(0, 10)
          : null,
        listingDate: row['~ListingDate']
          ? String(row['~ListingDate']).slice(0, 10)
          : null,
        totalIssueCr: parseNum(
          row['Total Issue Amount (Incl.Firm reservations) (Rs.cr.)'] ?? row['Issue Amount (Rs.cr.)']
        ),
        freshCapitalCr: parseNum(row['Fresh Capital (Rs.cr.)']),
        freshCapitalPct: parseNum(row['Fresh Capital as % of Issue Amount']),
        ofsCr: parseNum(row['Offer for sale (Rs.cr.)']),
        ofsPct: parseNum(row['Offer for sale as % of Issue Amount']),
        leadManager: stripHtml(row['Left Lead Manager']) || null,
        listingAt: stripHtml(row['Listing at']) || null,
        chittorgarhUrl,
      };
    });
  } catch {
    return [];
  }
}
