// Aparece na hora do clique se a página ainda não estiver pré-carregada.
export default function Loading() {
  const block =
    "motion-safe:animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950";
  return (
    <main
      aria-busy
      aria-label="Carregando"
      className="mx-auto grid w-full max-w-[1400px] flex-1 content-start gap-4 px-4 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-3"
    >
      <div className={`${block} h-[28rem] lg:col-span-2`} />
      <div className="grid content-start gap-4 sm:gap-6">
        <div className={`${block} h-36`} />
        <div className={`${block} h-36`} />
      </div>
    </main>
  );
}
