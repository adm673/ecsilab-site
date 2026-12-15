import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

// Entrega o HTML do simulador só para quem tem acesso:
// - facilitador logado: equipe Écsilab (portal_admins) ou usuário com cliente = 'simulador';
// - equipe do torneio: código de acesso válido no cabeçalho x-codigo (abre o modo da equipe,
//   que só recebe do banco os dados que a equipe pode ver).
// O arquivo fica fora de public/ para não ser acessível por link direto.

const url = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;

const SEM_CACHE = { "Cache-Control": "no-store" };

function negar(status: number, mensagem: string) {
  return Response.json({ erro: mensagem }, { status, headers: SEM_CACHE });
}

async function liberado(token: string): Promise<boolean> {
  if (!url || !key) return false;
  const banco = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: usuario, error } = await banco.auth.getUser(token);
  if (error || !usuario.user) return false;
  // As regras de RLS só deixam cada usuário ver as próprias linhas.
  const [admin, cliente] = await Promise.all([
    banco.from("portal_admins").select("user_id").limit(1),
    banco.from("portal_clientes").select("cliente").eq("cliente", "simulador").limit(1),
  ]);
  return Boolean(admin.data?.length) || Boolean(cliente.data?.length);
}

async function codigoValido(codigo: string): Promise<boolean> {
  if (!url || !key || !/^[A-Za-z0-9]{4,16}$/.test(codigo)) return false;
  const banco = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await banco.rpc("simulador_painel", { p_codigo: codigo });
  return !error && data != null;
}

async function responder(request: Request) {
  const codigo = request.headers.get("x-codigo");
  if (codigo !== null) {
    if (!(await codigoValido(codigo))) return negar(403, "Código de equipe inválido.");
    return entregar();
  }
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return negar(401, "Faça login para abrir o simulador.");
  if (!(await liberado(token))) return negar(403, "Esta conta não tem acesso ao simulador.");
  return entregar();
}

async function entregar() {
  const { default: html } = await import("@/simulador/simulador.html?raw");
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", ...SEM_CACHE },
  });
}

export const Route = createFileRoute("/api/simulador")({
  server: {
    handlers: {
      GET: ({ request }) => responder(request),
    },
  },
});
