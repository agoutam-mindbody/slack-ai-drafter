// Slack callback / action / block IDs
export const SHORTCUT_CALLBACK_ID = 'draft_from_message' as const;
export const MODAL_CALLBACK_ID = 'draft_modal_submit' as const;
export const SELECT_ALL_ACTION_ID = 'select_all_action' as const;
export const SELECT_ALL_VALUE = 'select_all' as const;
export const SELECT_ALL_BLOCK_ID = 'message_select_all' as const;
export const MESSAGE_SELECT_BLOCK_PREFIX = 'message_select_' as const;
export const MESSAGE_ACTION_PREFIX = 'selected_messages_' as const;
export const TONE_BLOCK_ID = 'tone_select' as const;
export const TONE_ACTION_ID = 'tone' as const;
export const INSTRUCTION_BLOCK_ID = 'instruction_input' as const;
export const INSTRUCTION_ACTION_ID = 'instruction' as const;
export const DRAFT_RESULT_CALLBACK_ID = 'draft_result_submit' as const;
export const REGENERATE_ACTION_ID = 'regenerate_draft' as const;
export const DRAFT_TEXT_BLOCK_ID = 'draft_text' as const;
export const DRAFT_TEXT_ACTION_ID = 'draft_content' as const;

// Regex for matching message checkbox action IDs
export const MESSAGE_ACTION_PATTERN = /^selected_messages_\d+$/;

// Tone options
export const TONES = ['Professional', 'Friendly', 'Assertive', 'Concise'] as const;
export type Tone = (typeof TONES)[number];
export const DEFAULT_TONE: Tone = 'Professional';

// Limits
export const MAX_MESSAGES = 20;
export const MESSAGES_PER_BLOCK = 10;
export const MAX_OPTION_TEXT_BYTES = 75;
export const TRUNCATE_CHARS = 70;
export const PRIVATE_METADATA_BYTE_LIMIT = 2800;
export const MAX_INSTRUCTION_LENGTH = 500;
export const MAX_TOKENS = 1024;
export const MAX_CONTEXT_TOKENS = 100_000;
export const BEDROCK_TIMEOUT_MS = 30_000;
export const THREAD_FETCH_LIMIT = 21;

// Bedrock
export const BEDROCK_API_VERSION = 'bedrock-2023-05-31' as const;

// Channel access errors that indicate the bot isn't in the channel
export const CHANNEL_ACCESS_ERRORS = new Set(['not_in_channel', 'channel_not_found']);
