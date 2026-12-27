import { getEnvironment, turnstileSiteKeys } from "@repo/config/site";
import { getLocale } from "@repo/i18n/runtime";
import { useEffect, useRef } from "react";

interface TurnstileApi {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      language: string;
      callback: (token: string) => void;
      "expired-callback": () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const siteKey = turnstileSiteKeys[getEnvironment(import.meta.env.MODE)];
let script: Promise<void> | undefined;

/** Loads the Turnstile script once. After a failure, the next form tries again. */
function loadScript(): Promise<void> {
  script ??= new Promise((resolve, reject) => {
    const element = document.createElement("script");
    element.src = scriptUrl;
    element.onload = () => resolve();
    element.onerror = () => {
      script = undefined;
      reject(new Error("The Turnstile script did not load"));
    };
    document.head.appendChild(element);
  });
  return script;
}

interface TurnstileProps {
  /** Receives a token that works once, or an empty text when it expires. */
  onToken: (token: string) => void;
  /** Change it after each attempt to get a new token. */
  attempt: number;
}

/** Anti-robot check of Cloudflare. Shows nothing in local, where the server does not ask for it. */
export function Turnstile({ onToken, attempt }: TurnstileProps) {
  const container = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks for a new token.
  useEffect(() => {
    if (!siteKey) return;
    let widgetId: string | undefined;
    let isGone = false;
    loadScript()
      .then(() => {
        if (isGone || !container.current) return;
        widgetId = window.turnstile?.render(container.current, {
          sitekey: siteKey,
          language: getLocale(),
          callback: onToken,
          "expired-callback": () => onToken(""),
        });
      })
      .catch((error) => console.error(error));
    return () => {
      isGone = true;
      onToken("");
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [onToken, attempt]);

  return <div ref={container} />;
}
