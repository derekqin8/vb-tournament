"use client";

import { useRef } from "react";

/** A "?" button that explains a setting: tap or press it, or hover with a mouse. Tap elsewhere or press Esc to close. */
export function Hint({ id, about, children }: { id: string; about: string; children: string }) {
  const tip = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  return (
    <>
      <button type="button" className="hint" aria-label={`About ${about}`} popoverTarget={id} popoverTargetAction="show"
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse" || tip.current?.matches(":popover-open")) return;
          hovered.current = true;
          tip.current?.showPopover({ source: e.currentTarget });
        }}
        onClick={() => { hovered.current = false; }}
        onPointerLeave={() => { if (hovered.current) tip.current?.hidePopover(); hovered.current = false; }}>
        <span aria-hidden="true">?</span>
      </button>
      <div ref={tip} id={id} popover="auto" className="tip">{children}</div>
    </>
  );
}
