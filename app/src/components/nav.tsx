import { signOutAction } from "@/lib/auth-actions";
import type { UsuarioAtual } from "@/lib/auth";

const ITENS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/entidades", label: "Entidades" },
  { href: "/lancamentos", label: "Lançamentos" },
  { href: "/importar", label: "Importar" },
  { href: "/classificacao", label: "Classificação" },
  { href: "/conciliacao", label: "Conciliação" },
  { href: "/recorrentes", label: "Recorrentes" },
  { href: "/metas", label: "Metas & Reserva" },
  { href: "/patrimonio", label: "Patrimônio" },
  { href: "/relatorios", label: "Relatórios" },
] as const;

export function NavBar({ current, usuario }: { current: string; usuario: UsuarioAtual }) {
  return (
    <header className="sticky top-0 z-10 border-b border-neutral-200 bg-white/80 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-3">
        <div className="flex items-center justify-between">
          <a href="/dashboard" className="text-sm font-bold tracking-tight text-neutral-900">
            💰 Casal Financeiro
          </a>
          <div className="flex items-center gap-3">
            <span className="text-sm text-neutral-500">
              {usuario.nome} <span className="text-neutral-300">·</span> {usuario.papel}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-full border border-neutral-200 px-3 py-1 text-xs text-neutral-500 transition hover:border-neutral-300 hover:text-neutral-900"
              >
                Sair
              </button>
            </form>
          </div>
        </div>
        <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1">
          {ITENS.map((item) => {
            const ativo = item.href === current;
            return (
              <a
                key={item.href}
                href={item.href}
                className={
                  "whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition " +
                  (ativo
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900")
                }
              >
                {item.label}
              </a>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
