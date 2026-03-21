import type { ModalView, KnownBlock, PlainTextOption } from '@slack/types';
import { stripForPreview } from './messageNormalizer';
import type { SlackMessage, ModalMetadata, ModalBuildOptions, DraftResultMetadata } from './types';
import {
  MODAL_CALLBACK_ID,
  DRAFT_RESULT_CALLBACK_ID,
  REGENERATE_ACTION_ID,
  DRAFT_TEXT_BLOCK_ID,
  DRAFT_TEXT_ACTION_ID,
  SELECT_ALL_ACTION_ID,
  SELECT_ALL_VALUE,
  SELECT_ALL_BLOCK_ID,
  MESSAGE_SELECT_BLOCK_PREFIX,
  MESSAGE_ACTION_PREFIX,
  TONE_BLOCK_ID,
  TONE_ACTION_ID,
  INSTRUCTION_BLOCK_ID,
  INSTRUCTION_ACTION_ID,
  TONES,
  DEFAULT_TONE,
  MESSAGES_PER_BLOCK,
  MAX_OPTION_TEXT_BYTES,
  TRUNCATE_CHARS,
  PRIVATE_METADATA_BYTE_LIMIT,
  MAX_INSTRUCTION_LENGTH,
} from './constants';

function truncateToByteLimit(str: string, maxBytes: number): string {
  let truncated = str.slice(0, TRUNCATE_CHARS);
  if (str.length > TRUNCATE_CHARS) truncated += '...';

  while (Buffer.byteLength(truncated, 'utf8') > maxBytes) {
    truncated = truncated.slice(0, -4) + '...';
  }
  return truncated;
}

function buildMessageOption(msg: SlackMessage): PlainTextOption {
  const preview = stripForPreview(msg.text || '') || '[non-text message]';
  const label = `@${msg.user}: ${preview}`;
  const truncated = truncateToByteLimit(label, MAX_OPTION_TEXT_BYTES);

  return {
    text: { type: 'plain_text', text: truncated },
    value: msg.ts,
  };
}

function buildCheckboxBlock(messages: SlackMessage[], blockIndex: number): KnownBlock {
  return {
    type: 'section',
    block_id: `${MESSAGE_SELECT_BLOCK_PREFIX}${blockIndex}`,
    text: {
      type: 'mrkdwn',
      text: blockIndex === 0 ? 'Select messages to include:' : 'More messages:',
    },
    accessory: {
      type: 'checkboxes',
      action_id: `${MESSAGE_ACTION_PREFIX}${blockIndex}`,
      options: messages.map(buildMessageOption),
    },
  };
}

function buildToneOptions(): PlainTextOption[] {
  return TONES.map((tone) => ({
    text: { type: 'plain_text' as const, text: tone },
    value: tone,
  }));
}

export function buildModal(messages: SlackMessage[], metadata: ModalBuildOptions): ModalView {
  const allTimestamps = messages.map((m) => m.ts);

  const metaPayload: ModalMetadata = {
    channel: metadata.channel,
    threadTs: metadata.threadTs,
    isThread: metadata.isThread,
    userId: metadata.userId,
    allTimestamps,
  };

  let privateMetadata = JSON.stringify(metaPayload);

  if (Buffer.byteLength(privateMetadata, 'utf8') > PRIVATE_METADATA_BYTE_LIMIT) {
    metaPayload.allTimestamps = null;
    privateMetadata = JSON.stringify(metaPayload);
  }

  const selectAllAvailable = metaPayload.allTimestamps !== null;

  const toneOptions = buildToneOptions();
  const defaultToneOption = toneOptions.find((o) => o.value === DEFAULT_TONE)!;

  const blocks: KnownBlock[] = [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: 'Choose messages, tone, and optional instructions.',
      },
    },
  ];

  if (selectAllAvailable) {
    blocks.push({
      type: 'section',
      block_id: SELECT_ALL_BLOCK_ID,
      text: { type: 'mrkdwn', text: 'Quick select:' },
      accessory: {
        type: 'checkboxes',
        action_id: SELECT_ALL_ACTION_ID,
        options: [
          {
            text: { type: 'plain_text', text: 'Select All Messages' },
            value: SELECT_ALL_VALUE,
          },
        ],
      },
    });
  }

  blocks.push({ type: 'divider' });

  for (let i = 0; i < messages.length; i += MESSAGES_PER_BLOCK) {
    const chunk = messages.slice(i, i + MESSAGES_PER_BLOCK);
    blocks.push(buildCheckboxBlock(chunk, Math.floor(i / MESSAGES_PER_BLOCK)));
  }

  blocks.push(
    { type: 'divider' },
    {
      type: 'input',
      block_id: TONE_BLOCK_ID,
      label: { type: 'plain_text', text: 'Tone' },
      element: {
        type: 'static_select',
        action_id: TONE_ACTION_ID,
        initial_option: defaultToneOption,
        options: toneOptions,
      },
    },
    {
      type: 'input',
      block_id: INSTRUCTION_BLOCK_ID,
      optional: true,
      label: { type: 'plain_text', text: 'Custom Instruction' },
      element: {
        type: 'plain_text_input',
        action_id: INSTRUCTION_ACTION_ID,
        placeholder: { type: 'plain_text', text: 'e.g., Summarize and agree with the main points' },
        max_length: MAX_INSTRUCTION_LENGTH,
        multiline: true,
      },
    },
  );

  return {
    type: 'modal',
    callback_id: MODAL_CALLBACK_ID,
    private_metadata: privateMetadata,
    title: { type: 'plain_text', text: 'Draft Reply with AI' },
    submit: { type: 'plain_text', text: 'Generate Draft' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks,
  };
}

export function buildLoadingModal(metadata: DraftResultMetadata): ModalView {
  return {
    type: 'modal',
    callback_id: DRAFT_RESULT_CALLBACK_ID,
    private_metadata: JSON.stringify(metadata),
    title: { type: 'plain_text', text: 'Draft Reply with AI' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: ':hourglass_flowing_sand: *Generating your draft...*' },
      },
    ],
  };
}

export function buildDraftResultModal(draft: string, metadata: DraftResultMetadata): ModalView {
  return {
    type: 'modal',
    callback_id: DRAFT_RESULT_CALLBACK_ID,
    private_metadata: JSON.stringify(metadata),
    title: { type: 'plain_text', text: 'Your Draft' },
    submit: { type: 'plain_text', text: 'Post Reply' },
    close: { type: 'plain_text', text: 'Done' },
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: "Here's your AI-generated draft. Edit below, then post or regenerate.",
        },
      },
      {
        type: 'input',
        block_id: DRAFT_TEXT_BLOCK_ID,
        label: { type: 'plain_text', text: 'Draft' },
        element: {
          type: 'plain_text_input',
          action_id: DRAFT_TEXT_ACTION_ID,
          multiline: true,
          initial_value: draft,
        },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            action_id: REGENERATE_ACTION_ID,
            text: { type: 'plain_text', text: ':arrows_counterclockwise: Regenerate' },
          },
        ],
      },
    ],
  };
}

export function buildErrorModal(message: string, metadata: DraftResultMetadata): ModalView {
  return {
    type: 'modal',
    callback_id: DRAFT_RESULT_CALLBACK_ID,
    private_metadata: JSON.stringify(metadata),
    title: { type: 'plain_text', text: 'Draft Reply with AI' },
    close: { type: 'plain_text', text: 'Close' },
    blocks: [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: `:warning: ${message}` },
      },
      {
        type: 'actions',
        elements: [
          {
            type: 'button',
            action_id: REGENERATE_ACTION_ID,
            text: { type: 'plain_text', text: ':arrows_counterclockwise: Try Again' },
          },
        ],
      },
    ],
  };
}
