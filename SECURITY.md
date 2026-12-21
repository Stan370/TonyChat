# Security Policy

## BYOK Security Architecture

- **Zero-Trust Direct Mode:** For CORS-compatible providers (Google Gemini, OpenRouter, Anthropic, Groq, Mistral, local Ollama, and Custom endpoints), API requests go directly from the user's browser to the provider. Keys never leave the browser.
- **Stateless Proxy Mode:** For providers that require a server proxy (OpenAI, DeepSeek, xAI, Zhipu, SiliconFlow), keys are forwarded via the `X-Provider-Key` header strictly to complete that single request and are never stored or logged.
- **SSRF Protection:** Custom proxy base URLs supplied via `X-Provider-Base-Url` must be public HTTPS endpoints; loopback, private LAN, and cloud metadata IP ranges are rejected.
- **Sandboxed Artifacts:** Generated HTML/SVG previews run inside an `iframe` with `sandbox="allow-scripts allow-modals allow-pointer-lock"` (without `allow-same-origin`), isolating them from TonyChat's `localStorage`, `sessionStorage`, and DOM.

## Reporting a Vulnerability

If you discover a security vulnerability (XSS, SSRF, sandbox escape, key leakage, or dependency CVE):

1. **Do not** open a public issue with exploit details.
2. Use GitHub's **Private Vulnerability Reporting** ("Report a vulnerability" under the Security tab) or contact the repository maintainer directly.
3. Include steps to reproduce, affected files/versions, and potential impact.

We aim to acknowledge reports within 48 hours and ship fixes promptly.
