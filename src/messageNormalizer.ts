import type { WebClient } from '@slack/web-api';
import type { SlackMessage } from './types';

const userCache = new Map<string, string>();

async function resolveUserId(client: WebClient, userId: string): Promise<string> {
  const cached = userCache.get(userId);
  if (cached) return cached;

  try {
    const result = await client.users.info({ user: userId });
    const profile = result.user?.profile;
    const name = profile?.display_name || profile?.real_name || userId;
    userCache.set(userId, name);
    return name;
  } catch {
    userCache.set(userId, userId);
    return userId;
  }
}

function applyRegexTransforms(text: string | undefined): string {
  if (!text) return '';

  return text
    .replace(/<@(U[A-Z0-9]+)>/g, '@$1')
    .replace(/<#C[A-Z0-9]+\|([^>]+)>/g, '#$1')
    .replace(/<(https?:\/\/[^|>]+)\|([^>]+)>/g, '$2 ($1)')
    .replace(/<(https?:\/\/[^>]+)>/g, '$1')
    .replace(/<!here>/g, '@here')
    .replace(/<!channel>/g, '@channel')
    .replace(/<!everyone>/g, '@everyone')
    .replace(/[\u200B\u200C\u200D\uFEFF]/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
}

interface BlockElement {
  text?: string;
}

interface BlockSection {
  elements?: BlockElement[];
}

interface RichTextBlock {
  type: string;
  elements?: BlockSection[];
}

function extractTextFallback(message: SlackMessage): string {
  if (message.text) return message.text;

  if (message.attachments?.length) {
    const att = message.attachments[0];
    if (att.fallback) return att.fallback;
    if (att.text) return att.text;
  }

  if (message.blocks?.length) {
    for (const block of message.blocks as RichTextBlock[]) {
      if (block.type === 'rich_text' && block.elements) {
        const parts: string[] = [];
        for (const section of block.elements) {
          if (section.elements) {
            for (const el of section.elements) {
              if (el.text) parts.push(el.text);
            }
          }
        }
        if (parts.length) return parts.join('');
      }
    }
  }

  return '[non-text message]';
}

export function stripForPreview(text: string): string {
  return applyRegexTransforms(text);
}

export async function normalizeSlackText(message: SlackMessage, client: WebClient): Promise<string> {
  const raw = extractTextFallback(message);
  let text = applyRegexTransforms(raw);

  const mentionPattern = /@(U[A-Z0-9]+)/g;
  const mentions = [...text.matchAll(mentionPattern)];
  for (const match of mentions) {
    const displayName = await resolveUserId(client, match[1]);
    text = text.replace(`@${match[1]}`, `@${displayName}`);
  }

  return text;
}

export async function getDisplayName(client: WebClient, userId: string): Promise<string> {
  return resolveUserId(client, userId);
}
