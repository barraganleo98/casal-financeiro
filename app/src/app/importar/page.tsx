import { requireUsuario } from "@/lib/auth";
import { NavBar } from "@/components/nav";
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
    <>
      <NavBar current="/importar" usuario={usuario} />
      <main className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <h1 className="text-xl font-bold text-neutral-900">Importar extrato</h1>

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
    </>
  );
}
