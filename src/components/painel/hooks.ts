"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Quotes } from "@/lib/painel-types";

// ---- preferência em cookie -------------------------------------------------
// Cookie (e não localStorage) para o servidor já renderizar certo: com os
// valores ocultos, eles nem chegam a piscar na tela.

const listeners = new Set<() => void>();

function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export function useCookie(name: string, initial: string): [string, (v: string) => void] {
  const value = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => readCookie(name) ?? "",
    () => initial,
  );
  const set = useCallback(
    (v: string) => {
      document.cookie = `${name}=${v}; path=/; max-age=31536000; samesite=lax`;
      listeners.forEach((l) => l());
    },
    [name],
  );
  return [value, set];
}

// ---- cotações ao vivo ------------------------------------------------------
// Fica fora do componente para o número não voltar atrás quando a pessoa sai
// do painel e volta pela cópia em cache da página.

const POLL_MS = 5 * 60_000;
let latest: Quotes = {};

function merge(a: Quotes, b: Quotes): Quotes {
  const out = { ...a };
  for (const [id, quote] of Object.entries(b)) {
    if ((quote.updatedAt ?? "") >= (out[id]?.updatedAt ?? "")) out[id] = quote;
  }
  return out;
}

export function useLiveQuotes(initial: Quotes) {
  const [fetched, setFetched] = useState<Quotes | null>(null);
  const [status, setStatus] = useState<"ok" | "loading" | "error">("ok");
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setStatus("loading");
    try {
      const res = await fetch("/api/quotes", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
      latest = merge(latest, (await res.json()).quotes as Quotes);
      setFetched(latest);
      setStatus("ok");
    } catch {
      setStatus("error");
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refresh]);

  return { quotes: fetched ? merge(initial, fetched) : initial, status, refresh };
}

// ---- última visita ---------------------------------------------------------

interface Visit {
  v: number;
  at: number;
}

const GAP_MS = 60 * 60_000; // menos de 1h conta como a mesma visita
const previousVisits = new Map<string, Visit | null>();

/** patrimônio visto na visita anterior (só neste aparelho), ou null */
export function useLastVisit(key: string, current: number): Visit | null {
  const visit = useSyncExternalStore(
    () => () => {},
    () => {
      if (!previousVisits.has(key)) {
        let stored: Visit | null = null;
        try {
          stored = JSON.parse(localStorage.getItem(key) ?? "null");
        } catch {
          // armazenamento bloqueado: segue sem a comparação
        }
        previousVisits.set(key, stored && Date.now() - stored.at > GAP_MS ? stored : null);
      }
      return previousVisits.get(key) ?? null;
    },
    () => null,
  );
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify({ v: current, at: Date.now() }));
    } catch {
      // idem
    }
  }, [key, current]);
  return visit;
}

// ---- número que anda até o novo valor -------------------------------------

export function useAnimatedNumber(target: number, resetKey: string): number {
  const [state, setState] = useState({ shown: target, key: resetKey });
  const from = useRef(target);
  // trocar de pessoa é outro número, não uma variação: pula direto
  const jumped = state.key !== resetKey;

  useEffect(() => {
    const start = from.current;
    const still =
      jumped || start === target || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = still ? 1 : Math.min(1, (t - t0) / 900);
      const value = start + (target - start) * (1 - (1 - k) ** 3);
      from.current = k === 1 ? target : value;
      setState({ shown: from.current, key: resetKey });
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, resetKey, jumped]);

  return jumped ? target : state.shown;
}
