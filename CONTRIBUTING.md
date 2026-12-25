# Contributing to TonyChat

Thank you for your interest in contributing to **TonyChat**!

## Guiding Principles

1. **BYOK & Privacy First** — TonyChat must stay zero-database and work out of the box with visitors' own API keys (preferring Zero-Trust direct browser requests whenever a provider supports CORS).
2. **Lightweight & Fast** — Avoid heavy server dependencies, unnecessary third-party bloat, or tracking scripts.
3. **Clean Model Compatibility** — Never break saved user chats or custom agents when providers release or retire models.

## Local Setup

```bash
git clone https://github.com/Stan370/TonyChat.git
cd TonyChat
npm install
npm run dev
```

## Before Opening a Pull Request

Run the full verification suite locally:

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Great First Contributions

- Submitting community agents in `data/community-agents.json` or community use cases in `data/community-usecases.json` (or using the **Submit via GitHub** button in `/store` and `/usecases`)
- Adding playable single-file HTML demos in `public/examples/sites/` (with 16:10 covers in `public/examples/covers/`)
- Updating model catalogs and provider capabilities in `lib/modelConfig.ts` and `lib/providers.ts`
- Improving accessibility, mobile ergonomics, and internationalization (i18n)
- Expanding test coverage in `tests/`

## Reporting Issues

Please open a GitHub issue using one of our templates with reproduction steps, browser/OS info, and screenshots when relevant.
