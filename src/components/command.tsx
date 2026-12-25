"use client";

import { useState, useTransition, type ReactNode } from "react";
import { act, type Result } from "../app/admin/actions";
import type { Command } from "../tournament/commands";

/** Runs a server action, tracking progress and any problem to show. */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (work: () => Promise<Result>, done?: () => void) =>
    start(async () => {
      try {
        const result = await work();
        setError(result.error);
        if (!result.error) done?.();
      } catch {
        setError("Couldn't reach the server. Check your connection and try again.");
      }
    });
  return { pending, error, run };
}

export function useCommand(id: string) {
  const { pending, error, run } = useAction();
  return { pending, error, send: (command: Command, done?: () => void) => run(() => act(id, command), done) };
}

export const Problem = ({ children }: { children?: string }) =>
  children ? <p className="error" role="alert">{children}</p> : null;

/** A button for one command. With `confirm`, it asks first, in place. */
export function Cmd({ id, command, children, primary, confirm, disabled }: {
  id: string; command: Command; children: ReactNode; primary?: boolean; confirm?: string; disabled?: boolean;
}) {
  const { pending, error, send } = useCommand(id);
  const [asking, setAsking] = useState(false);
  const cls = `btn${primary ? " primary" : ""}`;
  return (
    <div className="cmd">
      {asking ? (
        <div className="row" role="group" aria-label={confirm}>
          <span>{confirm}</span>
          <button className={cls} disabled={pending} onClick={() => send(command, () => setAsking(false))}>Yes</button>
          <button className="btn quiet" disabled={pending} onClick={() => setAsking(false)}>Cancel</button>
        </div>
      ) : (
        <button className={cls} disabled={disabled || pending} onClick={() => (confirm ? setAsking(true) : send(command))}>
          {pending ? "Saving…" : children}
        </button>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}
