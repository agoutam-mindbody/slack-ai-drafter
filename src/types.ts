import type { Tone } from './constants';
import type { Block } from '@slack/types';

export interface SlackMessage {
  ts: string;
  user: string;
  text?: string;
  blocks?: Block[];
  attachments?: Array<{ fallback?: string; text?: string }>;
  bot_id?: string;
  subtype?: string;
}

export interface ModalMetadata {
  channel: string;
  threadTs: string;
  isThread: boolean;
  userId: string;
  allTimestamps: string[] | null;
}

export interface ModalBuildOptions {
  channel: string;
  threadTs: string;
  isThread: boolean;
  userId: string;
}

export interface FormState {
  tone: Tone;
  instruction: string;
  selectedByBlock: Record<string, string[]>;
  totalOptions: number;
  totalSelected: number;
}

export interface RebuildBlocksOptions {
  selectAllChecked: boolean;
  selectedByBlock: Record<string, string[]>;
  tone: string;
  instruction: string;
}

export interface DraftResultMetadata {
  channel: string;
  threadTs: string;
  isThread: boolean;
  userId: string;
  selectedTimestamps: string[];
  tone: Tone;
  instruction: string;
}

export interface BedrockResponseBody {
  content: Array<{ type: string; text: string }>;
}

export interface SlackApiError {
  data?: { error?: string };
}
