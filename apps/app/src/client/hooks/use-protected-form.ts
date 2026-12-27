import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

/**
 * Sends a form protected by Turnstile. A token works only once, so a new one is asked after each
 * attempt. Spread `turnstile` on the `Turnstile` component.
 */
export function useProtectedForm<Values>(send: (values: Values, token: string) => Promise<void>) {
  const [token, setToken] = useState("");
  const [attempt, setAttempt] = useState(0);
  const mutation = useMutation({
    mutationFn: (values: Values) => send(values, token),
    onSettled: () => setAttempt((count) => count + 1),
  });
  return { mutation, turnstile: { onToken: setToken, attempt } };
}
