import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/supabase/session";

// O cabeçalho mora aqui para não ser refeito a cada troca de página. Nada de
// banco neste arquivo: o nome vem do próprio token da sessão.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser(await createClient());
  if (!user) redirect("/login");

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 pb-[calc(4rem+env(safe-area-inset-bottom))] dark:bg-black sm:pb-0">
      <Header userName={user.name} />
      {children}
    </div>
  );
}
