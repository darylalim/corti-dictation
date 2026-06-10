# corti-dictation

A medical dictation web app built with the Corti SDK — a SOAP-sectioned note
editor with real-time transcription and voice commands, powered by the
[`@corti/dictation-web`](https://www.npmjs.com/package/@corti/dictation-web)
web component and Next.js (App Router).

## What it does

- **SOAP note editor** — Subjective, Objective, Assessment, and Plan sections,
  all visible at once; final transcripts land in the active section, interim
  text shows greyed out beneath it.
- **Voice commands** — say _"go to assessment section"_, _"switch to next
  section"_, _"delete the last sentence"_, _"delete that"_, or _"clear
  section"_. The full list lives behind the **Voice commands** button next to
  the mic.
- **Medical formatting** — automatic punctuation, numerals above nine, and
  abbreviated measurements, so "HbA1c seven point two percent" renders as
  "HbA1c 7.2%".
- **Credits readout** — the footer shows credits consumed by the streaming
  session (`pending…` while the session is open; the final figure arrives when
  it ends).

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in your credentials from the
   [Corti Console](https://console.corti.app) (Developer Quickstart → API
   credentials):

   ```env
   CORTI_TENANT_NAME=your_tenant_name_here
   CORTI_CLIENT_ID=your_client_id_here
   CORTI_CLIENT_SECRET=your_client_secret_here
   CORTI_ENVIRONMENT=us
   ```

3. Run the dev server and open <http://localhost:3000>:

   ```bash
   npm run dev
   ```

## Architecture

- `src/app/api/token/route.ts` — server route that exchanges the client
  credentials for a short-lived browser token scoped to `transcribe` only.
  The client secret never reaches the browser.
- `src/components/dictation-app.tsx` — client component hosting the
  `<corti-dictation>` element: token wiring via `authConfig` (with automatic
  refresh), transcript/command/usage event handling, and the SOAP editor.
- `src/lib/sentences.ts` — sentence-aware delete used by the
  "delete the last sentence" voice command.

Docs: [Dictation overview](https://docs.corti.ai/sdk/dictation/overview) ·
[Component auth](https://docs.corti.ai/sdk/dictation/authentication) ·
[JS SDK auth](https://docs.corti.ai/sdk/js/authentication)
