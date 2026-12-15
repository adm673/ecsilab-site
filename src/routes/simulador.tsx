import { createFileRoute } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { useEffect, useState } from "react";

import { OvelhaPoeira } from "@/components/ovelha-poeira";
import { Login, Tela } from "@/components/portal-acesso";
import { portal, sair } from "@/lib/portal";
import { criarPonteFacilitador } from "@/lib/torneio";

export const Route = createFileRoute("/simulador")({
  head: () => ({
    meta: [
      { title: "Simulador | Torneio de Decisões Écsilab" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AreaSimulador,
});

type Estado =
  | { tipo: "carregando" }
  | { tipo: "login" }
  | { tipo: "sem-acesso" }
  | { tipo: "erro" }
  | { tipo: "ok"; html: string };

function AreaSimulador() {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  async function carregar() {
    if (!portal) return setEstado({ tipo: "login" });
    const { data } = await portal.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return setEstado({ tipo: "login" });
    try {
      const resposta = await fetch("/api/simulador", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (resposta.status === 401) return setEstado({ tipo: "login" });
      if (resposta.status === 403) return setEstado({ tipo: "sem-acesso" });
      if (!resposta.ok) return setEstado({ tipo: "erro" });
      const html = await resposta.text();
      // O simulador lê e grava o torneio no banco por esta ponte (mesma origem do iframe).
      window.ecsilabPonte = criarPonteFacilitador();
      setEstado({ tipo: "ok", html });
    } catch {
      setEstado({ tipo: "erro" });
    }
  }

  useEffect(() => {
    void carregar();
    const sub = portal?.auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT") void carregar();
    });
    return () => {
      sub?.data.subscription.unsubscribe();
      delete window.ecsilabPonte;
    };
  }, []);

  if (estado.tipo === "carregando") {
    return (
      <Tela>
        <OvelhaPoeira pairar className="pointer-events-none absolute h-px w-px" />
        <p className="mt-4 text-sm text-paper/60">Carregando…</p>
      </Tela>
    );
  }
  if (estado.tipo === "login") {
    return (
      <Login
        rotulo="Simulador"
        titulo="Torneio de Decisões"
        descricao="Entre com o acesso enviado pela Écsilab para abrir o simulador."
      />
    );
  }
  if (estado.tipo === "sem-acesso" || estado.tipo === "erro") {
    return (
      <Tela>
        <h1 className="text-2xl font-bold">
          {estado.tipo === "sem-acesso" ? "Sem acesso ao simulador" : "Não foi possível abrir"}
        </h1>
        <p className="mt-3 text-paper/70">
          {estado.tipo === "sem-acesso"
            ? "Esta conta não tem acesso ao simulador. Fale com a Écsilab."
            : "Tente novamente em instantes."}
        </p>
        <button
          onClick={() => void sair()}
          className="mt-6 rounded-md bg-accent px-4 py-2 font-semibold text-ink"
        >
          Sair
        </button>
      </Tela>
    );
  }
  return (
    <>
      <iframe
        title="Torneio de Decisões TOC"
        srcDoc={estado.html}
        className="fixed inset-0 h-full w-full border-0"
      />
      <button
        onClick={() => void sair()}
        className="fixed bottom-4 left-4 z-10 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-ink/80 px-3 py-1.5 text-sm text-paper/80 backdrop-blur transition hover:border-accent hover:text-accent"
      >
        <LogOut size={15} aria-hidden="true" />
        Sair
      </button>
    </>
  );
}
