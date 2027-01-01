import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/session";
import { refreshQuotes } from "@/lib/quote-refresh";

export const maxDuration = 30;

// POST porque grava preço novo quando o atual está velho
export async function POST() {
  const supabase = await createClient();
  const user = await getSessionUser(supabase);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ quotes: await refreshQuotes(supabase) });
  } catch (e) {
    console.error("quotes", e);
    return NextResponse.json({ error: "Falha ao atualizar cotações" }, { status: 502 });
  }
}
