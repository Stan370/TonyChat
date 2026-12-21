# Security Policy

## Threat Model & Three-Tier BYOK Trust Architecture

We do not ask users to blindly trust a hosted frontend with their master API keys. Even in Browser-Direct mode, a cautious user may reasonably worry about hosted frontend tampering or snooping browser extensions. TonyChat addresses this across three progressive layers:

### 1. Identity Substitution & Blast-Radius Limits (OAuth PKCE)
- **OpenRouter OAuth 2.0 PKCE (Recommended):** Users authenticate on `openrouter.ai`, set an explicit spending limit (including `$0` for 20+ `:free` models), and receive a scoped, app-specific key exchanged directly from the browser (`POST https://openrouter.ai/api/v1/auth/keys`). Access can be revoked in one click at `openrouter.ai/settings/keys`.
- **First-Party Providers:** For providers that do not offer third-party OAuth PKCE (OpenAI, Anthropic, Google AI Studio, DeepSeek, xAI, Groq), we recommend creating a dedicated, budget-capped API key for TonyChat and enabling **Session only** (`sessionStorage`) in Settings.

### 2. Physical Isolation (Defeating Malicious Extensions & Hosted Risk)
- **Self-Hosting (Docker / Vercel):** Putting API keys in your own server's `.env.local` keeps credentials out of browser JavaScript entirely — browser extensions cannot read them.
- **Local Ollama:** Connect directly to `http://localhost:11434/v1` with zero external servers and zero API keys.
- **Extension Isolation:** On hosted deployments, using a clean browser profile + **Session only** storage isolates credentials from third-party extensions.

### 3. Self-Verification ("Don't Trust, Verify")
- **DevTools Network Verification:** Press `F12 → Network` while chatting in Direct Mode to confirm requests go straight to `openrouter.ai`, `generativelanguage.googleapis.com`, or `api.anthropic.com` — never to TonyChat's server.
- **Build Provenance:** Vercel deployments expose `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` in the UI (`Verify privacy` modal & footer), linking directly to the exact open-source commit on GitHub.

### Additional Hardening
- **Stateless Proxy Mode:** When proxy fallback is used, keys travel in `X-Provider-Key` strictly for that single request and are never stored or logged.
- **SSRF Protection:** Custom proxy base URLs supplied via `X-Provider-Base-Url` must be public HTTPS endpoints; loopback, private LAN, and cloud metadata IP ranges are rejected.
- **Sandboxed Artifacts:** Generated HTML/SVG previews run inside an `iframe` with `sandbox="allow-scripts allow-modals allow-pointer-lock"` (without `allow-same-origin`), isolating them from TonyChat's storage and DOM.

## Reporting a Vulnerability

If you discover a security vulnerability (XSS, SSRF, sandbox escape, key leakage, or dependency CVE):

1. **Do not** open a public issue with exploit details.
2. Use GitHub's **Private Vulnerability Reporting** ("Report a vulnerability" under the Security tab) or contact the repository maintainer directly.
3. Include steps to reproduce, affected files/versions, and potential impact.

We aim to acknowledge reports within 48 hours and ship fixes promptly.
