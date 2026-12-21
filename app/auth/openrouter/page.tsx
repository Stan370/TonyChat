"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle, ExternalLink, RefreshCw, Shield } from "react-feather";
import { saveModel, setProviderKey } from "@/lib/agentStore";
import { verifyKeyDirect } from "@/lib/browserDirect";
import { exchangeOpenRouterCode, OPENROUTER_KEYS_MANAGE_URL, startOpenRouterOAuth } from "@/lib/openrouterOAuth";

export default function OpenRouterCallbackPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center bg-canvas text-sm text-muted">Connecting OpenRouter…</div>}>
      <OpenRouterCallback />
    </Suspense>
  );
}

function OpenRouterCallback() {
  const router = useRouter();
  const params = useSearchParams();
  const code = params.get("code");
  const oauthError = params.get("error");
  const ranRef = useRef(false);

  const [state, setState] = useState<
    | { kind: "working"; step: string }
    | { kind: "done"; modelCount: number; returnTo: string }
    | { kind: "error"; message: string }
  >({ kind: "working", step: "Exchanging PKCE authorization code directly with OpenRouter…" });

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    if (oauthError) {
      setState({
        kind: "error",
        message: oauthError === "access_denied" ? "Authorization was canceled on OpenRouter." : `OpenRouter returned an error: ${oauthError}`,
      });
      return;
    }
    if (!code) {
      setState({ kind: "error", message: "Missing authorization code from OpenRouter." });
      return;
    }

    (async () => {
      try {
        const { key, returnTo, pendingModel } = await exchangeOpenRouterCode(code);
        setState({ kind: "working", step: "Loading free & available OpenRouter models directly from your browser…" });
        const check = await verifyKeyDirect({ provider: "openrouter", apiKey: key });
        const models = check.ok ? check.models : undefined;

        setProviderKey("openrouter", {
          key,
          direct: true,
          authMethod: "oauth",
          models,
          verifiedAt: new Date().toISOString(),
        });

        const chosenModel = pendingModel || "openrouter:openrouter/free";
        saveModel(chosenModel);

        setState({ kind: "done", modelCount: models?.length ?? 1, returnTo });
        setTimeout(() => {
          router.replace(returnTo);
        }, 900);
      } catch (err) {
        setState({
          kind: "error",
          message: err instanceof Error ? err.message : "Could not complete OpenRouter sign-in.",
        });
      }
    })();
  }, [code, oauthError, router]);

  return (
    <div className="flex h-full items-center justify-center bg-canvas p-4">
      <div className="card w-full max-w-md p-6 text-center">
        {state.kind === "working" && (
          <>
            <RefreshCw size={28} className="mx-auto animate-spin text-accent" />
            <h1 className="mt-4 text-lg font-semibold">Connecting OpenRouter</h1>
            <p className="mt-1.5 text-sm text-muted">{state.step}</p>
            <p className="mt-3 inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <Shield size={12} /> Zero-Trust PKCE · Exchanged directly in your browser
            </p>
          </>
        )}

        {state.kind === "done" && (
          <>
            <CheckCircle size={30} className="mx-auto text-emerald-600 dark:text-emerald-400" />
            <h1 className="mt-4 text-lg font-semibold">OpenRouter connected</h1>
            <p className="mt-1.5 text-sm text-muted">
              Unlocked {state.modelCount} free models in Direct Mode. You can adjust limits or revoke access anytime in OpenRouter.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href={state.returnTo} className="btn-primary text-xs">
                Continue to TonyChat
              </Link>
              <a
                href={OPENROUTER_KEYS_MANAGE_URL}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary text-xs"
              >
                Manage / Revoke <ExternalLink size={12} />
              </a>
            </div>
          </>
        )}

        {state.kind === "error" && (
          <>
            <AlertTriangle size={28} className="mx-auto text-red-600 dark:text-red-400" />
            <h1 className="mt-4 text-lg font-semibold">OpenRouter sign-in incomplete</h1>
            <p className="mt-1.5 text-sm text-muted">{state.message}</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => startOpenRouterOAuth({ returnTo: "/settings" })}
                className="btn-primary text-xs"
              >
                Try again
              </button>
              <Link href="/settings#openrouter" className="btn-secondary text-xs">
                Back to Settings
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
