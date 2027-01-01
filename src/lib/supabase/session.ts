import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export interface SessionUser {
  id: string;
  email: string | null;
  /** nome do cadastro, direto do token — evita consultar profiles */
  name: string;
}

// Usuário da sessão validando o JWT localmente (getClaims/JWKS) em vez de
// chamar a API de auth do Supabase a cada página — o proxy já renovou a sessão
// nesta request, então aqui é só leitura do token. cache() faz layout e página
// dividirem a mesma validação (createClient também é memoizado por request).
export const getSessionUser = cache(
  async (supabase: SupabaseClient): Promise<SessionUser | null> => {
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    const email = typeof claims.email === "string" ? claims.email : null;
    const meta = (claims.user_metadata ?? {}) as Record<string, unknown>;
    const name = [meta.name, meta.full_name].find((n) => typeof n === "string" && n.trim());
    return {
      id: String(claims.sub),
      email,
      name: typeof name === "string" ? name : (email?.split("@")[0] ?? ""),
    };
  },
);
