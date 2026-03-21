# Slack AI Drafter

Personal Slack app that uses **generative AI** (Anthropic **Claude** on **Amazon Bedrock**) to draft **clearer, more concise replies** in Slack. It runs **locally**, connects over **Socket Mode**, and is implemented in **TypeScript** for type safety.

## What it does

- Adds a **message shortcut** (“Draft Reply with AI”) that opens a modal on the message you used it on (`callback_id` matches `SHORTCUT_CALLBACK_ID` in `src/constants.ts`).
- Loads **thread replies** (if the message is in a thread) or recent **channel history** (if not).
- Lets you **choose which messages** to include, pick a **tone** (Professional, Friendly, Assertive, Concise), and add an optional **custom instruction**.
- Calls **Bedrock** to generate a draft; you can **edit**, **regenerate**, and **post** the reply to the channel or thread.

## Requirements

- **Node.js 20+** (start scripts use `node --env-file=.env`).
- A **Slack app** created from this repo’s [`manifest.json`](manifest.json) (or equivalent settings): **Socket Mode**, **Interactivity**, and the **message shortcut** above.
- **AWS** credentials on your machine with permission to invoke your chosen Bedrock model, plus **Bedrock model access** enabled for that model in your account/region.

## Slack app setup

1. [Create an app from a manifest](https://api.slack.com/reference/manifests#creating_apps_using_manifests) and paste the contents of **`manifest.json`**.
2. After creation, open **Settings → Basic Information → App-Level Tokens** → **Generate Token** with scope **`connections:write`** → this is **`SLACK_APP_TOKEN`** (`xapp-...`).
3. **OAuth & Permissions** → **Install to Workspace** → copy the **Bot User OAuth Token** → **`SLACK_BOT_TOKEN`** (`xoxb-...`).
4. **Basic Information** → **Signing Secret** → **`SLACK_SIGNING_SECRET`**.

The manifest already enables **Socket Mode**, **Interactivity**, the **message shortcut** (`draft_from_message`), and bot scopes used by the code (`conversations.history` / `conversations.replies`, `chat:write`, `users.info` via `users:read`, plus `groups:history` / `mpim:history` for private channels and group DMs). Trim scopes in Slack if you only use public channels and DMs.

Invite the bot to channels where you want to use the shortcut.

## Environment variables

Copy [`.env.example`](.env.example) to `.env` and set:

| Variable | Description |
|----------|-------------|
| `SLACK_BOT_TOKEN` | Bot User OAuth Token (`xoxb-...`) |
| `SLACK_APP_TOKEN` | App-level token for Socket Mode (`xapp-...`, scope `connections:write`) |
| `SLACK_SIGNING_SECRET` | Signing secret from app settings |
| `AWS_REGION` | Region for Bedrock (e.g. `us-east-1`) |
| `ANTHROPIC_MODEL` | Bedrock model ID for Anthropic Claude (e.g. `anthropic.claude-3-sonnet-20240229-v1:0`) |

The AWS SDK uses the **default credential provider chain** (`aws configure`, environment variables, SSO, etc.); those secrets are **not** listed in `.env.example`.

Optional: **`PORT`** — Bolt listens on this (default `3000` in `src/app.ts`).

## Install and run

```bash
npm install
cp .env.example .env
# edit .env with your Slack tokens and Bedrock model/region
npm start
```

Development (restarts the Node process when files change):

```bash
npm run dev
```

## Usage

1. In Slack, use the **message shortcut** on a message (⋯ menu → **Draft Reply with AI** or your workspace label for that shortcut).
2. Select messages, tone, and optional instructions → **Generate Draft**.
3. Edit if needed → **Post Reply**, or **Regenerate**.

If the bot is **not in the channel**, you get an ephemeral message asking you to add it. Only **non-bot** messages are listed (up to **20**). Very large contexts may be **truncated** before Bedrock; generation stops after about **30 seconds** (`BEDROCK_TIMEOUT_MS` in `src/constants.ts`).

## Project layout

| Path | Role |
|------|------|
| `src/app.ts` | Bolt app, Socket Mode, handler registration |
| `src/slackHandlers.ts` | Shortcut, modal submit, actions, post reply |
| `src/modalBuilder.ts` | Modal views (selection, loading, result, error) |
| `src/contextBuilder.ts` | Fetch history/replies, build XML context for the model |
| `src/messageNormalizer.ts` | Slack text cleanup, user display names |
| `src/bedrock.ts` | Bedrock `InvokeModel` for Claude |
| `src/constants.ts` | Callback IDs, tones, limits |
| `src/types.ts` | Shared TypeScript types |

## Scripts

- `npm run build` — compile TypeScript to `dist/`
- `npm run build:watch` — watch-mode compile
- `npm start` — build then run with `.env`
- `npm run dev` — build then run with Node `--watch`

## License

MIT (see `package.json`).
