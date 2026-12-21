import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Cliente Supabase para Server Components / Server Actions / Route Handlers.
 * Usa a anon key: a sessão do usuário (cookie) é quem decide o que ele pode
 * ver no Supabase Auth. O acesso aos dados de negócio passa pelo Drizzle
 * (app/src/db), filtrando tenant_id explicitamente — ver src/lib/auth.ts.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // chamado de um Server Component sem permissão de escrita;
            // o middleware cuida de renovar a sessão nesse caso.
          }
        },
      },
    },
  );
}
