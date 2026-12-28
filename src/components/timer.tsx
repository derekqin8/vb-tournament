"use client";

import { useEffect, useState } from "react";
import type { ExpectedTime } from "../tournament/times";

export function Timer({ startedAt, minutes }: { startedAt: number; minutes: number }) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === undefined) return <span className="timer">--:--</span>;
  const left = Math.min(minutes * 60, Math.ceil((startedAt + minutes * 60_000 - now) / 1000));
  if (left <= 0) return <span className="timer up">Time's up</span>;
  return <span className="timer" role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>;
}

export function LocalTime({ at }: { at: string }) {
  const [text, setText] = useState("");
  useEffect(() => setText(new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })), [at]);
  return <time dateTime={at}>{text}</time>;
}

/** When a round should begin. Shows nothing if that isn't known. */
export function Expected({ time, label = "Expected start:" }: { time?: ExpectedTime; label?: string }) {
  return time ? <p className="expected">{label} <strong><When time={time} /></strong></p> : null;
}

export const When = ({ time }: { time: ExpectedTime }) => ("clock" in time ? time.clock : <LocalTime at={new Date(time.at).toISOString()} />);
