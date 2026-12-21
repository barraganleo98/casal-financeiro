import { requireUsuario } from "@/lib/auth";
import { listEntidades } from "@/db/queries/entidades";
import { listContasBancarias } from "@/db/queries/contas-bancarias";
import { ImportarForm } from "./form";

export default async function ImportarPage() {
  const usuario = await requireUsuario();
  const [entidades, contas] = await Promise.all([
    listEntidades(usuario.tenantId),
    listContasBancarias(usuario.tenantId),
  ]);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Importar extrato</h1>
        <a href="/lancamentos" className="text-sm underline">
          ← Lançamentos
        </a>
      </header>

      <p className="text-sm text-neutral-500">
        Hoje só reconhece o layout genérico de texto (ver parser/bancos/README.md)
        — não é nenhum banco real nomeado ainda (R2.3 em docs/REQUISITOS.md).
        Se o PDF não for reconhecido, nada é gravado.
      </p>

      {entidades.length === 0 ? (
        <p className="text-neutral-500">
          Cadastre uma entidade e uma conta bancária em /entidades antes de importar.
        </p>
      ) : (
        <ImportarForm entidades={entidades} contas={contas} />
      )}
    </main>
  );
}
