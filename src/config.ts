import dotenv from 'dotenv';

dotenv.config();

export interface TrackerConfig {
  ntfyTopic: string;
  ntfyServer: string;
  ntfyToken: string | null;
  ipoSegment: 'MAINBOARD' | 'ALL';
  minAlertScore: number;
  alertMode: 'CLOSING_TODAY_ONLY' | 'OPEN_AND_CLOSING' | 'ALL';
  /** Scheduled runs before this IST time (minutes since midnight) send nothing. Default 14:00. */
  alertNotBeforeIstMinutes: number;
}

function sanitizeOptionalString(val: string | undefined, maxLength = 256): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new Error(`Configuration value exceeds maximum allowed length (${maxLength}).`);
  }
  return trimmed;
}

export function loadConfig(overrides?: Partial<TrackerConfig>): TrackerConfig {
  const rawSegment = (process.env.IPO_SEGMENT || 'MAINBOARD').trim().toUpperCase();
  const ipoSegment: 'MAINBOARD' | 'ALL' =
    rawSegment === 'ALL' ? 'ALL' : 'MAINBOARD';

  const rawAlertMode = (process.env.ALERT_MODE || 'CLOSING_TODAY_ONLY').trim().toUpperCase();
  const alertMode: TrackerConfig['alertMode'] =
    rawAlertMode === 'ALL'
      ? 'ALL'
      : rawAlertMode === 'OPEN_AND_CLOSING'
        ? 'OPEN_AND_CLOSING'
        : 'CLOSING_TODAY_ONLY';

  const parsedMinScore = Number(process.env.MIN_ALERT_SCORE ?? '60');
  const minAlertScore =
    Number.isFinite(parsedMinScore) && parsedMinScore >= 0 && parsedMinScore <= 100
      ? parsedMinScore
      : 60;

  const gate = /^(\d{1,2}):(\d{2})$/.exec((process.env.ALERT_NOT_BEFORE_IST || '14:00').trim());
  const alertNotBeforeIstMinutes =
    gate && Number(gate[1]) < 24 && Number(gate[2]) < 60
      ? Number(gate[1]) * 60 + Number(gate[2])
      : 14 * 60;

  const rawNtfyServer = sanitizeOptionalString(process.env.NTFY_SERVER, 200) || 'https://ntfy.sh';
  let ntfyServer = 'https://ntfy.sh';
  try {
    const parsedUrl = new URL(rawNtfyServer);
    if (parsedUrl.protocol !== 'https:') {
      throw new Error('NTFY_SERVER must use HTTPS');
    }
    ntfyServer = parsedUrl.origin;
  } catch {
    ntfyServer = 'https://ntfy.sh';
  }

  const ntfyTopic =
    sanitizeOptionalString(process.env.NTFY_TOPIC, 128) || 'aviral-ipo-alpha-9482';

  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(ntfyTopic)) {
    throw new Error('Invalid NTFY_TOPIC format (use 3-128 alphanumeric, dash, or underscore characters)');
  }

  return {
    ntfyTopic,
    ntfyServer,
    ntfyToken: sanitizeOptionalString(process.env.NTFY_TOKEN, 256),
    ipoSegment,
    minAlertScore,
    alertMode,
    alertNotBeforeIstMinutes,
    ...overrides,
  };
}
