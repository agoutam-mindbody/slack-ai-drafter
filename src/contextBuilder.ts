import type { WebClient } from '@slack/web-api';
import { normalizeSlackText, getDisplayName } from './messageNormalizer';
import { MAX_MESSAGES, THREAD_FETCH_LIMIT } from './constants';
import type { SlackMessage } from './types';

const messageCache = new Map<string, SlackMessage[]>();

function cacheKey(channel: string, threadTs: string | null): string {
  return `${channel}:${threadTs || 'channel'}`;
}

function isBotMessage(msg: SlackMessage): boolean {
  return !!msg.bot_id || msg.subtype === 'bot_message';
}

async function fetchFromSlack(
  client: WebClient,
  channel: string,
  threadTs: string,
  isThread: boolean,
): Promise<SlackMessage[]> {
  if (isThread) {
    const result = await client.conversations.replies({
      channel,
      ts: threadTs,
      limit: THREAD_FETCH_LIMIT,
    });
    const messages = (result.messages || []) as SlackMessage[];
    return messages.filter((m) => m.ts !== threadTs);
  }

  const result = await client.conversations.history({
    channel,
    limit: MAX_MESSAGES,
  });
  return (result.messages || []) as SlackMessage[];
}

export async function fetchMessages(
  client: WebClient,
  channel: string,
  threadTs: string,
  isThread: boolean,
): Promise<SlackMessage[]> {
  const raw = await fetchFromSlack(client, channel, threadTs, isThread);
  const key = cacheKey(channel, threadTs);
  messageCache.set(key, raw);

  return raw
    .filter((m) => !isBotMessage(m))
    .slice(0, MAX_MESSAGES)
    .map((m) => ({
      ts: m.ts,
      user: m.user,
      text: m.text,
      blocks: m.blocks,
      attachments: m.attachments,
    }));
}

export async function buildContext(
  client: WebClient,
  channel: string,
  threadTs: string | null,
  selectedTimestamps: string[],
): Promise<string> {
  const tsSet = new Set(selectedTimestamps);
  const key = cacheKey(channel, threadTs);

  let allMessages = messageCache.get(key);
  if (allMessages) {
    messageCache.delete(key);
  } else {
    allMessages = await fetchFromSlack(client, channel, threadTs || '', !!threadTs);
  }

  const selected = allMessages.filter((m) => tsSet.has(m.ts));

  const parts: string[] = [];
  for (let i = 0; i < selected.length; i++) {
    const msg = selected[i];
    const displayName = await getDisplayName(client, msg.user);
    const normalizedText = await normalizeSlackText(msg, client);
    parts.push(`<msg author="${displayName}" seq="${i + 1}">\n${normalizedText}\n</msg>`);
  }

  return parts.join('\n');
}
