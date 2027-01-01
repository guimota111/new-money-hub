"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/login/actions";
import { ThemeToggle } from "@/components/theme-toggle";

const LINKS = [
  { href: "/", label: "Painel", owns: ["/assets"], icon: "M4 19V11M10 19V5M16 19v-6M22 19H2" },
  { href: "/consultor", label: "Consultor", owns: [], icon: "M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" },
  { href: "/movements", label: "Movimentos", owns: ["/import"], icon: "M7 4v16M7 4 3 8M7 4l4 4M17 20V4M17 20l4-4M17 20l-4-4" },
  { href: "/connections", label: "Conexões", owns: [], icon: "M9 15l6-6M10.5 6.5 13 4a5 5 0 0 1 7 7l-2.5 2.5M13.5 17.5 11 20a5 5 0 0 1-7-7l2.5-2.5" },
];

// Desktop: uma linha. Celular: a navegação vira barra fixa no rodapé, ao
// alcance do polegar. prefetch traz a página inteira em segundo plano, então o
// clique troca de tela sem esperar o servidor.
export function Header({ userName }: { userName: string }) {
  const pathname = usePathname();
  const under = (base: string) => pathname === base || pathname.startsWith(`${base}/`);
  return (
    <header className="flex items-center gap-6 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800 sm:px-6">
      <Link href="/" prefetch className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
        New Money Hub
      </Link>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-zinc-800 dark:bg-zinc-950 sm:static sm:flex-1 sm:gap-5 sm:border-0 sm:bg-transparent sm:pb-0 sm:shadow-none! sm:dark:bg-transparent"
      >
        {LINKS.map((link) => {
          const active =
            (link.href === "/" ? pathname === "/" : under(link.href)) || link.owns.some(under);
          return (
            <Link
              key={link.href}
              href={link.href}
              prefetch
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-1 py-2 text-xs sm:flex-none sm:py-1 sm:text-sm ${
                active
                  ? "font-medium text-zinc-950 dark:text-cyan-400"
                  : "text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
              }`}
            >
              <svg
                width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden
                className="sm:hidden"
              >
                <path d={link.icon} />
              </svg>
              {link.label}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-4">
        <ThemeToggle />
        <span className="hidden text-sm text-zinc-500 md:inline">{userName}</span>
        <form action={signOut}>
          <button
            type="submit"
            className="text-sm text-zinc-500 underline hover:text-zinc-950 dark:hover:text-zinc-50"
          >
            Sair
          </button>
        </form>
      </div>
    </header>
  );
}
