import fs from 'node:fs';
import path from 'node:path';
import { EvaluatedIPO } from '../types/ipo.js';
import { istDateString } from '../utils/date.js';

export interface AlertRecord {
  ipoId: string;
  lastStatus: string;
  lastTier: string;
  lastAlertDate: string;
}

export interface AlertStateFile {
  updatedAt: string;
  /** IST date (YYYY-MM-DD) of the last "tracker is alive" heartbeat push. */
  lastHeartbeatDate?: string;
  /** IST date of the last "do not apply" digest push. */
  lastSkipDigestDate?: string;
  records: Record<string, AlertRecord>;
}

const DEFAULT_STATE_PATH = path.resolve(process.cwd(), 'data', 'alert-state.json');

export function loadAlertState(filePath = DEFAULT_STATE_PATH): AlertStateFile {
  try {
    if (!fs.existsSync(filePath)) {
      return { updatedAt: new Date().toISOString(), records: {} };
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as AlertStateFile;
    if (!parsed || typeof parsed.records !== 'object') {
      return { updatedAt: new Date().toISOString(), records: {} };
    }
    return parsed;
  } catch {
    return { updatedAt: new Date().toISOString(), records: {} };
  }
}

export function saveAlertState(state: AlertStateFile, filePath = DEFAULT_STATE_PATH): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  state.updatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

export function shouldAlertForIPO(
  evaluated: EvaluatedIPO,
  state: AlertStateFile,
  todayStr = istDateString()
): boolean {
  const prev = state.records[evaluated.ipo.id];
  if (!prev) return true;

  // Always re-alert when an IPO transitions into CLOSING_TODAY
  if (evaluated.ipo.status === 'CLOSING_TODAY' && prev.lastStatus !== 'CLOSING_TODAY') {
    return true;
  }

  // Always re-alert if status changes (e.g., UPCOMING -> OPEN)
  if (evaluated.ipo.status !== prev.lastStatus) {
    return true;
  }

  // Always re-alert if conviction tier upgraded
  if (evaluated.convictionTier !== prev.lastTier && evaluated.convictionTier !== 'AVOID') {
    return true;
  }

  // On CLOSING_TODAY, allow at most one alert on that date
  if (evaluated.ipo.status === 'CLOSING_TODAY' && prev.lastAlertDate !== todayStr) {
    return true;
  }

  return false;
}

export function recordAlertSent(
  evaluatedList: EvaluatedIPO[],
  state: AlertStateFile,
  todayStr = istDateString()
): void {
  for (const item of evaluatedList) {
    state.records[item.ipo.id] = {
      ipoId: item.ipo.id,
      lastStatus: item.ipo.status,
      lastTier: item.convictionTier,
      lastAlertDate: todayStr,
    };
  }
}
