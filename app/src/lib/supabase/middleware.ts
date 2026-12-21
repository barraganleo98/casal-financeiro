import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// /api/telegram-webhook não tem sessão Supabase (quem chama é o Telegram,
// não alguém logado) — autentica sozinho via X-Telegram-Bot-Api-Secret-Token
// dentro da própria rota (ver src/app/api/telegram-webhook/route.ts),
// igual o Worker antigo fazia.
const PUBLIC_PATHS = ["/login", "/api/telegram-webhook"];

/**
 * Renova o cookie de sessão do Supabase Auth a cada request e redireciona
 * pra /login quem não está autenticado. Chamado pelo src/middleware.ts.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublic = PUBLIC_PATHS.some((p) => request.nextUrl.pathname.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}
