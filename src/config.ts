import dotenv from 'dotenv';

dotenv.config();

export interface TrackerConfig {
  slackBotToken: string | null;
  slackChannelId: string | null;
  slackMentionUserId: string | null;
  slackWebhookUrl: string | null;
  ntfyTopic: string | null;
  ntfyServer: string;
  ntfyToken: string | null;
  ipoSegment: 'MAINBOARD' | 'ALL';
  minAlertScore: number;
  alertMode: 'ACTIONABLE' | 'ALL';
}

function sanitizeOptionalString(val: string | undefined, maxLength = 256): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (
    !trimmed ||
    trimmed.startsWith('xoxb-your-') ||
    trimmed.includes('hooks.slack.com/services/T00000000/')
  ) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new Error(`Configuration value exceeds maximum allowed length (${maxLength}).`);
  }
  return trimmed;
}

function validateSlackWebhookUrl(raw: string | undefined): string | null {
  const sanitized = sanitizeOptionalString(raw, 512);
  if (!sanitized) return null;
  try {
    const parsed = new URL(sanitized);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'hooks.slack.com' ||
      !parsed.pathname.startsWith('/services/')
    ) {
      throw new Error('SLACK_WEBHOOK_URL must be a valid https://hooks.slack.com/services/... URL');
    }
    return sanitized;
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? err.message
        : 'SLACK_WEBHOOK_URL must be a valid https://hooks.slack.com/services/... URL'
    );
  }
}

export function loadConfig(overrides?: Partial<TrackerConfig>): TrackerConfig {
  const rawSegment = (process.env.IPO_SEGMENT || 'MAINBOARD').trim().toUpperCase();
  const ipoSegment: 'MAINBOARD' | 'ALL' =
    rawSegment === 'ALL' ? 'ALL' : 'MAINBOARD';

  const rawAlertMode = (process.env.ALERT_MODE || 'ACTIONABLE').trim().toUpperCase();
  const alertMode: 'ACTIONABLE' | 'ALL' =
    rawAlertMode === 'ALL' ? 'ALL' : 'ACTIONABLE';

  const parsedMinScore = Number(process.env.MIN_ALERT_SCORE ?? '60');
  const minAlertScore =
    Number.isFinite(parsedMinScore) && parsedMinScore >= 0 && parsedMinScore <= 100
      ? parsedMinScore
      : 60;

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

  return {
    slackWebhookUrl: validateSlackWebhookUrl(process.env.SLACK_WEBHOOK_URL),
    slackBotToken: sanitizeOptionalString(process.env.SLACK_BOT_TOKEN, 256),
    slackChannelId: sanitizeOptionalString(process.env.SLACK_CHANNEL_ID, 64),
    slackMentionUserId: sanitizeOptionalString(process.env.SLACK_MENTION_USER_ID, 64),
    ntfyTopic: sanitizeOptionalString(process.env.NTFY_TOPIC, 128),
    ntfyServer,
    ntfyToken: sanitizeOptionalString(process.env.NTFY_TOKEN, 256),
    ipoSegment,
    minAlertScore,
    alertMode,
    ...overrides,
  };
}
