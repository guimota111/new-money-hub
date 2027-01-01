import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Painel } from "@/components/painel/painel";
import { loadPainel } from "@/lib/painel-data";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/session";

export default async function PainelPage() {
  const supabase = await createClient();
  const user = await getSessionUser(supabase);
  if (!user) redirect("/login");

  const [data, cookieStore] = await Promise.all([loadPainel(supabase, user), cookies()]);
  if (!data) redirect("/onboarding");

  return (
    <Painel
      data={data}
      initialView={cookieStore.get("nmh_visao")?.value ?? ""}
      initialHidden={cookieStore.get("nmh_ocultar")?.value ?? ""}
    />
  );
}
