import type {
  AllMiddlewareArgs,
  SlackShortcutMiddlewareArgs,
  SlackViewMiddlewareArgs,
  SlackActionMiddlewareArgs,
  MessageShortcut,
  BlockAction,
  ViewSubmitAction,
} from '@slack/bolt';
import type { AnyBlock } from '@slack/types';
import { fetchMessages, buildContext } from './contextBuilder';
import { buildModal, buildLoadingModal, buildDraftResultModal, buildErrorModal } from './modalBuilder';
import { generateDraft } from './bedrock';
import type { ModalMetadata, DraftResultMetadata, FormState, RebuildBlocksOptions, SlackApiError } from './types';
import type { Tone } from './constants';
import {
  CHANNEL_ACCESS_ERRORS,
  SELECT_ALL_BLOCK_ID,
  SELECT_ALL_ACTION_ID,
  SELECT_ALL_VALUE,
  MESSAGE_SELECT_BLOCK_PREFIX,
  TONE_BLOCK_ID,
  TONE_ACTION_ID,
  TONES,
  INSTRUCTION_BLOCK_ID,
  INSTRUCTION_ACTION_ID,
  DRAFT_TEXT_BLOCK_ID,
  DRAFT_TEXT_ACTION_ID,
  MAX_INSTRUCTION_LENGTH,
  DEFAULT_TONE,
} from './constants';

// -- Helpers for view state & rebuild ----------------------------------------

interface CheckboxOption {
  text: { type: string; text: string };
  value: string;
}

interface ViewBlock {
  type: string;
  block_id?: string;
  text?: { type: string; text: string };
  label?: { type: string; text: string };
  optional?: boolean;
  accessory?: {
    type: string;
    action_id?: string;
    options?: CheckboxOption[];
    initial_options?: CheckboxOption[];
  };
  element?: {
    type: string;
    action_id?: string;
    options?: CheckboxOption[];
    initial_option?: CheckboxOption;
    initial_value?: string;
    placeholder?: { type: string; text: string };
    max_length?: number;
    multiline?: boolean;
  };
}

interface ViewState {
  values: Record<string, Record<string, {
    selected_option?: { value: string } | null;
    selected_options?: Array<{ value: string }>;
    value?: string | null;
  }>>;
}

function getFormState(blocks: ViewBlock[], state: ViewState): FormState {
  const values = state.values;
  const tone = (values[TONE_BLOCK_ID]?.[TONE_ACTION_ID]?.selected_option?.value || DEFAULT_TONE) as Tone;
  const instruction = values[INSTRUCTION_BLOCK_ID]?.[INSTRUCTION_ACTION_ID]?.value || '';

  const selectedByBlock: Record<string, string[]> = {};
  let totalOptions = 0;
  let totalSelected = 0;

  for (const block of blocks) {
    const blockId = block.block_id;
    if (!blockId?.startsWith(MESSAGE_SELECT_BLOCK_PREFIX) || blockId.startsWith(SELECT_ALL_BLOCK_ID)) continue;
    const actionId = block.accessory?.action_id;
    if (!actionId) continue;

    const opts = block.accessory!.options || [];
    totalOptions += opts.length;

    const checked = values[blockId]?.[actionId]?.selected_options || [];
    const checkedValues = checked.map((o) => o.value);
    totalSelected += checkedValues.length;
    selectedByBlock[blockId] = checkedValues;
  }

  return { tone, instruction, selectedByBlock, totalOptions, totalSelected };
}

function rebuildBlocks(blocks: ViewBlock[], opts: RebuildBlocksOptions): ViewBlock[] {
  const nonce = Date.now();
  const result: ViewBlock[] = [];

  for (const block of blocks) {
    const blockId = block.block_id;

    if (blockId?.startsWith(SELECT_ALL_BLOCK_ID)) {
      const option: CheckboxOption = {
        text: { type: 'plain_text', text: 'Select All Messages' },
        value: SELECT_ALL_VALUE,
      };
      result.push({
        type: 'section',
        block_id: `${SELECT_ALL_BLOCK_ID}-${nonce}`,
        text: { type: 'mrkdwn', text: 'Quick select:' },
        accessory: {
          type: 'checkboxes',
          action_id: SELECT_ALL_ACTION_ID,
          options: [option],
          ...(opts.selectAllChecked && { initial_options: [option] }),
        },
      });
      continue;
    }

    if (blockId?.startsWith(MESSAGE_SELECT_BLOCK_PREFIX) && block.accessory) {
      const options = block.accessory.options!;
      const selected = opts.selectedByBlock[blockId];
      const initialOptions = selected?.length
        ? options.filter((o) => selected.includes(o.value))
        : undefined;
      const baseId = blockId.split('-')[0];
      result.push({
        type: 'section',
        block_id: `${baseId}-${nonce}`,
        text: block.text,
        accessory: {
          type: 'checkboxes',
          action_id: block.accessory.action_id,
          options,
          ...(initialOptions && { initial_options: initialOptions }),
        },
      });
      continue;
    }

    if (blockId === TONE_BLOCK_ID) {
      const toneOptions: CheckboxOption[] = TONES.map((t) => ({
        text: { type: 'plain_text', text: t },
        value: t,
      }));
      const selected = toneOptions.find((o) => o.value === opts.tone);
      result.push({
        type: 'input',
        block_id: TONE_BLOCK_ID,
        label: { type: 'plain_text', text: 'Tone' },
        element: {
          type: 'static_select',
          action_id: TONE_ACTION_ID,
          options: toneOptions,
          ...(selected && { initial_option: selected }),
        },
      });
      continue;
    }

    if (blockId === INSTRUCTION_BLOCK_ID) {
      result.push({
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
          ...(opts.instruction && { initial_value: opts.instruction }),
        },
      });
      continue;
    }

    result.push(block);
  }

  return result;
}

interface UpdatableView {
  id: string;
  callback_id: string;
  private_metadata: string;
  title: { type: string; text: string };
  submit?: { type: string; text: string } | null;
  close?: { type: string; text: string } | null;
}

async function updateModal(
  client: AllMiddlewareArgs['client'],
  view: UpdatableView,
  blocks: ViewBlock[],
): Promise<void> {
  await client.views.update({
    view_id: view.id,
    view: {
      type: 'modal' as const,
      callback_id: view.callback_id,
      private_metadata: view.private_metadata,
      title: view.title as { type: 'plain_text'; text: string },
      submit: view.submit as { type: 'plain_text'; text: string } | undefined,
      close: view.close as { type: 'plain_text'; text: string } | undefined,
      blocks: blocks as unknown as AnyBlock[],
    },
  });
}

// -- Shortcut handler --------------------------------------------------------

type ShortcutArgs = SlackShortcutMiddlewareArgs<MessageShortcut> & AllMiddlewareArgs;

export async function handleDraftShortcut({ shortcut, ack, client }: ShortcutArgs): Promise<void> {
  await ack();

  const channel = shortcut.channel.id;
  const messageTs = shortcut.message.ts;
  const threadTs = shortcut.message.thread_ts;
  const isThread = !!threadTs;
  const effectiveThreadTs = threadTs || messageTs;

  try {
    let messages;
    try {
      messages = await fetchMessages(client, channel, effectiveThreadTs, isThread);
    } catch (err: unknown) {
      const apiErr = err as SlackApiError;
      if (apiErr.data?.error && CHANNEL_ACCESS_ERRORS.has(apiErr.data.error)) {
        await client.chat.postEphemeral({
          channel,
          user: shortcut.user.id,
          text: 'I need to be added to this channel before I can read messages.',
        });
        return;
      }
      throw err;
    }

    if (!messages.length) {
      await client.chat.postEphemeral({
        channel,
        user: shortcut.user.id,
        text: 'No messages found to build context from.',
      });
      return;
    }

    const view = buildModal(messages, {
      channel,
      threadTs: effectiveThreadTs,
      isThread,
      userId: shortcut.user.id,
    });

    await client.views.open({
      trigger_id: shortcut.trigger_id,
      view,
    });
  } catch (error) {
    console.error('Error in draft shortcut handler:', error);
    try {
      await client.chat.postEphemeral({
        channel,
        user: shortcut.user.id,
        text: 'Something went wrong while preparing the draft modal. Please try again.',
      });
    } catch {
      // best-effort
    }
  }
}

// -- Action handlers ---------------------------------------------------------

type ActionArgs = SlackActionMiddlewareArgs<BlockAction> & AllMiddlewareArgs;

export async function handleSelectAllAction({ ack, body, client }: ActionArgs): Promise<void> {
  await ack();

  const view = body.view!;
  const blocks = view.blocks as ViewBlock[];
  const isChecked = body.actions[0].type === 'checkboxes'
    && ('selected_options' in body.actions[0])
    && (body.actions[0] as { selected_options: Array<{ value: string }> }).selected_options.some(
      (o) => o.value === SELECT_ALL_VALUE,
    );
  const { tone, instruction } = getFormState(blocks, view.state as ViewState);

  const selectedByBlock: Record<string, string[]> = {};
  for (const block of blocks) {
    const blockId = block.block_id;
    if (!blockId?.startsWith(MESSAGE_SELECT_BLOCK_PREFIX) || blockId.startsWith(SELECT_ALL_BLOCK_ID)) continue;
    selectedByBlock[blockId] = isChecked
      ? (block.accessory?.options || []).map((o) => o.value)
      : [];
  }

  try {
    const newBlocks = rebuildBlocks(blocks, { selectAllChecked: isChecked, selectedByBlock, tone, instruction });
    await updateModal(client, view as unknown as UpdatableView, newBlocks);
  } catch (error) {
    console.error('Error updating modal for Select All:', error);
  }
}

export async function handleMessageCheckboxAction({ ack, body, client }: ActionArgs): Promise<void> {
  await ack();

  const view = body.view!;
  const blocks = view.blocks as ViewBlock[];
  const { tone, instruction, selectedByBlock, totalOptions, totalSelected } = getFormState(
    blocks,
    view.state as ViewState,
  );
  const allSelected = totalOptions > 0 && totalSelected === totalOptions;

  try {
    const newBlocks = rebuildBlocks(blocks, { selectAllChecked: allSelected, selectedByBlock, tone, instruction });
    await updateModal(client, view as unknown as UpdatableView, newBlocks);
  } catch (error) {
    console.error('Error updating modal for checkbox toggle:', error);
  }
}

// -- View submission handler (selection form) --------------------------------

type ViewArgs = SlackViewMiddlewareArgs<ViewSubmitAction> & AllMiddlewareArgs;

export async function handleModalSubmit({ ack, client, view }: ViewArgs): Promise<void> {
  const meta: ModalMetadata = JSON.parse(view.private_metadata);
  const { channel, threadTs, isThread, userId } = meta;
  const values = (view.state as ViewState).values;

  const selectedTimestamps: string[] = [];
  let selectAllChosen = false;

  const selectAllKey = Object.keys(values).find((k) => k.startsWith(SELECT_ALL_BLOCK_ID));
  const selectAllOpts = selectAllKey
    ? values[selectAllKey]?.[SELECT_ALL_ACTION_ID]?.selected_options
    : undefined;
  if (selectAllOpts?.length) {
    selectAllChosen = selectAllOpts.some((opt) => opt.value === SELECT_ALL_VALUE);
  }

  if (selectAllChosen && meta.allTimestamps) {
    selectedTimestamps.push(...meta.allTimestamps);
  } else {
    for (const key of Object.keys(values)) {
      if (!key.startsWith(MESSAGE_SELECT_BLOCK_PREFIX) || key.startsWith(SELECT_ALL_BLOCK_ID)) continue;
      const actionKey = Object.keys(values[key])[0];
      const opts = values[key][actionKey]?.selected_options || [];
      for (const opt of opts) {
        selectedTimestamps.push(opt.value);
      }
    }
  }

  if (!selectedTimestamps.length) {
    const firstMsgBlock = Object.keys(values).find(
      (k) => k.startsWith(MESSAGE_SELECT_BLOCK_PREFIX) && !k.startsWith(SELECT_ALL_BLOCK_ID),
    );
    await ack({
      response_action: 'errors',
      errors: { [firstMsgBlock || 'unknown']: 'Please select at least one message.' },
    });
    return;
  }

  const tone = (values[TONE_BLOCK_ID]?.[TONE_ACTION_ID]?.selected_option?.value || DEFAULT_TONE) as Tone;
  const instruction = values[INSTRUCTION_BLOCK_ID]?.[INSTRUCTION_ACTION_ID]?.value || '';

  const resultMeta: DraftResultMetadata = {
    channel, threadTs, isThread, userId, selectedTimestamps, tone, instruction,
  };

  await ack({ response_action: 'update', view: buildLoadingModal(resultMeta) });

  try {
    const context = await buildContext(client, channel, isThread ? threadTs : null, selectedTimestamps);
    const draft = await generateDraft(context, tone, instruction);

    await client.views.update({
      view_id: view.id,
      view: buildDraftResultModal(draft, resultMeta),
    });
  } catch (error) {
    console.error('Error generating draft:', error);
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    const errorText = isTimeout
      ? 'The AI took too long to respond. Please try again with fewer messages.'
      : 'Something went wrong while generating your draft.';

    try {
      await client.views.update({
        view_id: view.id,
        view: buildErrorModal(errorText, resultMeta),
      });
    } catch {
      // best-effort
    }
  }
}

// -- Draft result handlers ---------------------------------------------------

export async function handleRegenerateAction({ ack, body, client }: ActionArgs): Promise<void> {
  await ack();

  const view = body.view!;
  const resultMeta: DraftResultMetadata = JSON.parse(view.private_metadata);
  const { channel, threadTs, isThread, selectedTimestamps, tone, instruction } = resultMeta;

  try {
    await client.views.update({
      view_id: view.id,
      view: buildLoadingModal(resultMeta),
    });

    const context = await buildContext(client, channel, isThread ? threadTs : null, selectedTimestamps);
    const draft = await generateDraft(context, tone, instruction);

    await client.views.update({
      view_id: view.id,
      view: buildDraftResultModal(draft, resultMeta),
    });
  } catch (error) {
    console.error('Error regenerating draft:', error);
    const isTimeout = error instanceof Error && error.name === 'AbortError';
    const errorText = isTimeout
      ? 'The AI took too long to respond. Please try again with fewer messages.'
      : 'Something went wrong while regenerating your draft.';

    try {
      await client.views.update({
        view_id: view.id,
        view: buildErrorModal(errorText, resultMeta),
      });
    } catch {
      // best-effort
    }
  }
}

export async function handleDraftResultSubmit({ ack, client, view }: ViewArgs): Promise<void> {
  const resultMeta: DraftResultMetadata = JSON.parse(view.private_metadata);
  const { channel, threadTs, isThread, userId } = resultMeta;
  const values = (view.state as ViewState).values;
  const draftText = values[DRAFT_TEXT_BLOCK_ID]?.[DRAFT_TEXT_ACTION_ID]?.value;

  if (!draftText?.trim()) {
    await ack({
      response_action: 'errors',
      errors: { [DRAFT_TEXT_BLOCK_ID]: 'Draft cannot be empty.' },
    });
    return;
  }

  await ack();

  try {
    await client.chat.postMessage({
      channel,
      text: draftText,
      ...(isThread && { thread_ts: threadTs }),
    });
  } catch (error) {
    console.error('Error posting draft reply:', error);
    try {
      await client.chat.postEphemeral({
        channel,
        user: userId,
        text: 'Failed to post your reply. Please try again.',
        ...(isThread && { thread_ts: threadTs }),
      });
    } catch {
      // best-effort
    }
  }
}
