# [TonyChat](https://tony-chat-nine.vercel.app/)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![BYOK](https://img.shields.io/badge/BYOK-Zero--Trust%20Direct-emerald)](#zero-trust-byok--privacy)

**A lightweight, local-first, bring-your-own-key (BYOK) AI Agent & Live Artifact Studio — with optional PostgreSQL cloud sync.**
Chat with **Claude 5.5**, **GPT-6**, **Gemini 4**, **DeepSeek**, **xAI Grok**, **Groq**, **OpenRouter**, **Mistral**, **Zhipu GLM**, **SiliconFlow**, **local Ollama**, or **any custom OpenAI-compatible endpoint** — and run generated HTML/SVG apps & games live right beside your chat. Works out of the box in zero-database guest mode, or connect PostgreSQL + Google/GitHub OAuth to sync chats, custom agents & favorites across devices.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FStan370%2FTonyChat)

![TonyChat home: prompt composer with agent and model pickers, quick actions and use case gallery](docs/screenshots/home.jpg)

---

## Why TonyChat?

- **1-Click OpenRouter OAuth PKCE (No Master Key).** Sign in on `openrouter.ai` (Google/GitHub supported), set a hard spending limit (even `$0` for 20+ `:free` models), and revoke access anytime in one click — zero client secrets, zero database.
- **Zero-Trust BYOK & Verifiable Privacy.** For CORS-enabled providers (OpenRouter, Google Gemini, Anthropic, Groq, Mistral, local Ollama, and Custom endpoints), your browser talks **directly** to the provider — verify it in 3 seconds via `F12 → Network`, inspect the live deployed Git Commit SHA, or self-host via Docker so keys never even enter browser JavaScript.
- **Start completely free (no credit card).** Paste a free API key from **Google AI Studio** (Gemini 4 Hydrogen / 3.8 Flash / Gemma 4), **OpenRouter** (20+ `:free` models), **Groq**, **Mistral**, **Zhipu GLM**, or connect your **local Ollama** instance directly from the browser.
- **Instant Live Artifacts.** Whenever an agent outputs a complete HTML page, browser game, or SVG, TonyChat streams it into a sandboxed side panel (`sandbox="allow-scripts"` without same-origin access) with live preview, code view, version switching, reload, and one-click download.
- **Playable Use Case Gallery (No Key Required).** 23 ready-made prompts including 8 hand-built interactive games & mini web apps you can play immediately without an API key, then remix with one click.
- **Rich Multimodal & Developer UX.** Drag or paste screenshots (`Ctrl+V`) for vision models, attach code/CSV/Markdown files, render **KaTeX math**, **Mermaid diagrams**, syntax-highlighted code, collapsible `<think>` reasoning traces, edit & resend messages, and export chats as Markdown or JSON backups.
- **Agent Marketplace.** 12 curated built-in agents plus create, edit, favorite, and share custom agents via self-contained URLs — works in zero-database guest mode or with optional cloud sync.
- **Optional Accounts & Cloud Sync (Google / GitHub OAuth).** Powered by Auth.js v5 + PostgreSQL (Drizzle ORM). Visitors can sign in with Google or GitHub to save their profile and sync chats, custom agents & favorites across devices — while LLM API keys stay strictly in their browser.

| Live game preview in chat | Playable use case examples |
| --- | --- |
| ![Chat with a generated Brick Breaker game running in the preview panel](docs/screenshots/chat-artifact.jpg) | ![Use case modal with a playable Block Stacker example](docs/screenshots/usecase.jpg) |

![Agent marketplace with categories, featured agents and search](docs/screenshots/marketplace.jpg)

---

## Zero-Trust BYOK & Privacy

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Your Browser (API keys stay browser-only — never stored in PostgreSQL)  │
│                                                                         │
│  Direct Mode (default for Gemini, OpenRouter, Anthropic, Groq,          │
│  Mistral, local Ollama, Custom):                                        │
│    Browser ────────────────── HTTPS / localhost ──────────────────▶ API │
│    (API key NEVER touches TonyChat's server)                            │
│                                                                         │
│  Proxy Fallback (OpenAI, DeepSeek, xAI, Zhipu, SiliconFlow):            │
│    Browser ── X-Provider-Key ──▶ /api/chat (stateless, never logged)    │
└─────────────────────────────────────────────────────────────────────────┘
```

- **Session-only key storage:** Toggle `Session only` in Settings to keep API keys exclusively in `sessionStorage` (wiped automatically when you close the tab).
- **Safe JSON backups:** Export/import your chats and custom agents anytime; API keys are intentionally excluded from exported files.
- **SSRF-protected custom proxy:** When using Custom OpenAI-compatible endpoints via the server proxy, private/loopback/metadata IPs and non-HTTPS URLs are strictly blocked.

---

## Supported Providers & Models

Catalog reviewed **2026-12-21**. In addition to the curated defaults below, TonyChat automatically discovers live models when you connect a key **and** lets you type any newly released model ID directly in the picker.

| Provider | Pricing (with your key) | Featured Models | Direct Mode | Get a Key |
| --- | --- | --- | :---: | --- |
| **Google Gemini** | Free tier (no card) | Gemini 4 Hydrogen, 3.8 Flash, 3.5 Flash-Lite, Gemma 4, Gemini 4 Neon / Carbon / Argon | Yes | [AI Studio](https://aistudio.google.com/apikey) |
| **OpenRouter** | Free (`:free` pool) | Free router (auto) + ~20 live `:free` models | Yes | [openrouter.ai](https://openrouter.ai/settings/keys) |
| **Groq** | Free tier (no card) | GPT-OSS 120B, Qwen 3.8 27B, GPT-OSS 20B + live discovery | Yes | [console.groq.com](https://console.groq.com/keys) |
| **Mistral** | Free Experiment plan | Mistral Small / Medium / Large, Codestral | Yes | [console.mistral.ai](https://console.mistral.ai/api-keys) |
| **Zhipu GLM** | Free tier | GLM-4.7-Flash, GLM-4-Flash (China & z.ai regions) | Proxy | [bigmodel.cn](https://bigmodel.cn/usercenter/proj-mgmt/apikeys) |
| **SiliconFlow** | Free tier | Qwen3 8B, GLM-4 9B, DeepSeek-R1 Qwen3 8B (China & Global) | Proxy | [siliconflow.cn](https://cloud.siliconflow.cn/account/ak) |
| **Anthropic** | Paid | Claude Opus 5.5, Fable 5.2, Sonnet 5.5, Haiku 5.5 | Yes | [platform.claude.com](https://platform.claude.com/) |
| **OpenAI** | Paid | GPT-6.2 Sol, GPT-6.3 Astra, GPT-6.1 Terra, GPT-6 Luna | Proxy | [platform.openai.com](https://platform.openai.com/api-keys) |
| **DeepSeek** | Paid (low cost) | DeepSeek-V4.1 Flash, DeepSeek Reasoner (V4 Pro) | Proxy | [platform.deepseek.com](https://platform.deepseek.com/api_keys) |
| **xAI (Grok)** | Paid | Grok 4.7, Grok 4.3 (1M context) | Proxy | [console.x.ai](https://console.x.ai/) |
| **Ollama (Local)** | 100% Free & Local | Any installed local model (start with `OLLAMA_ORIGINS=*`) | Yes | Local |
| **Custom OpenAI** | BYOK | Azure, Together, Fireworks, Cerebras, Qwen, Kimi, LM Studio, vLLM, OneAPI | Yes / Proxy | Any URL |

---

## Quick Start (Local)

Prerequisites: **Node.js 20+**

```bash
git clone https://github.com/Stan370/TonyChat.git
cd TonyChat
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and paste any free or paid API key in **Settings** (or via the inline **Connect** button in the model picker). No `.env.local` file is required for BYOK usage!

If you want to pre-configure server-side keys for self-hosting, copy `.env.example` to `.env.local` and fill in only the providers you want.

### Optional: Enable Google / GitHub Login & Cloud Sync (PostgreSQL)

TonyChat runs with **zero database** by default. To enable user accounts and cross-device sync (profile, conversations, custom agents, favorites — API keys remain browser-only):

1. Create a PostgreSQL database (Neon, Supabase, Vercel Postgres, or `docker compose --profile db up`) and set `DATABASE_URL` in `.env.local` (or Vercel Environment Variables).
2. Generate an Auth.js secret (`openssl rand -base64 32`) and set `AUTH_SECRET`.
3. Create OAuth credentials in [Google Cloud Console](https://console.cloud.google.com/apis/credentials) (and/or [GitHub Developer Settings](https://github.com/settings/developers)):
   - Google Authorized Redirect URI: `https://<your-domain>/api/auth/callback/google` (and `http://localhost:3000/api/auth/callback/google` for local dev)
   - GitHub Callback URL: `https://<your-domain>/api/auth/callback/github`
   - Set `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` (and optionally `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`).
4. Apply the database migrations once (works over HTTPS/WSS 443 for Neon and standard TCP for other PostgreSQL hosts):

```bash
npm run db:migrate
# or push directly with Drizzle Kit: npm run db:push
```

### Docker (Self-Hosting)

```bash
docker compose up --build
# Open http://localhost:3000
```

---

## Scripts

```bash
npm run dev        # Start Next.js dev server
npm run build      # Production build
npm run start      # Start production server
npm run lint       # Run ESLint
npm run typecheck  # Run strict TypeScript checks
npm test           # Run Vitest unit tests
npm run db:migrate # Apply Drizzle SQL migrations (supports Neon WSS/443 & Postgres)
npm run db:push    # Push schema directly via drizzle-kit
```

---

## Project Structure

- `app/` — Next.js App Router pages (`/`, `/chat`, `/store`, `/usecases`, `/settings`, `/account`, `/auth/openrouter`) and API routes (`/api/chat`, `/api/models`, `/api/auth`, `/api/account`, `/api/sync/*`)
- `app/components/` — Navigation shell, Portal-rendered pickers, Composer (text + vision), Artifact preview panel, Mermaid & KaTeX Markdown renderer, Quick-Connect BYOK & Trust modals, AuthProvider & SignInModal
- `lib/` — Provider registry (`providers.ts`), model catalog & resolution (`modelConfig.ts`), Zero-Trust browser-direct streaming (`browserDirect.ts`), OpenRouter OAuth PKCE (`openrouterOAuth.ts`), shared multimodal message formatting (`messageFormat.ts`), browser storage (`agentStore.ts`), cloud sync merge helpers (`syncMerge.ts`), artifact & thinking parsers (`artifacts.ts`, `thinking.ts`)
- `lib/db/` & `drizzle/` — Drizzle PostgreSQL schema (8 tables), automatic Neon Serverless / `postgres.js` lazy client, and SQL migrations (`scripts/db-migrate.mjs`)
- `lib/server/` — Server-side provider streaming adapters (`@anthropic-ai/sdk`, `openai`, `@google/genai`), model discovery, SSRF-safe auth, and IP rate limiting
- `tests/` — Vitest unit test suite

---

## Contributing & Security

- Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) to get started.
- To report a security issue responsibly, see [SECURITY.md](SECURITY.md).
- Licensed under the [MIT License](LICENSE).
