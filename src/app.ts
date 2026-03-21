import { App } from '@slack/bolt';
import {
  handleDraftShortcut,
  handleModalSubmit,
  handleSelectAllAction,
  handleMessageCheckboxAction,
  handleRegenerateAction,
  handleDraftResultSubmit,
} from './slackHandlers';
import {
  SHORTCUT_CALLBACK_ID,
  MODAL_CALLBACK_ID,
  DRAFT_RESULT_CALLBACK_ID,
  SELECT_ALL_ACTION_ID,
  REGENERATE_ACTION_ID,
  MESSAGE_ACTION_PATTERN,
} from './constants';

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
});

app.shortcut({ callback_id: SHORTCUT_CALLBACK_ID, type: 'message_action' }, handleDraftShortcut);
app.view(MODAL_CALLBACK_ID, handleModalSubmit);
app.view(DRAFT_RESULT_CALLBACK_ID, handleDraftResultSubmit);
app.action(SELECT_ALL_ACTION_ID, handleSelectAllAction);
app.action(REGENERATE_ACTION_ID, handleRegenerateAction);
app.action(MESSAGE_ACTION_PATTERN, handleMessageCheckboxAction);

app.error(async (error) => {
  console.error('Unhandled app error:', error);
});

(async () => {
  await app.start(Number(process.env.PORT) || 3000);
  console.log('Slack AI Drafter running');
})();
