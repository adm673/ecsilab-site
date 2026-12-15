import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { OvelhaPoeira } from "@/components/ovelha-poeira";
import { Tela } from "@/components/portal-acesso";
import { criarPonteEquipe } from "@/lib/torneio";

// Área das equipes do Torneio de Decisões: entra com o código que o facilitador passou.
// Não há conta: o código identifica a equipe e só libera o que ela pode ver.

const CHAVE = "ecsilab-torneio-codigo";

export const Route = createFileRoute("/torneio")({
  head: () => ({
    meta: [
      { title: "Torneio de Decisões | Área da equipe Écsilab" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AreaEquipe,
});

type Estado =
  { tipo: "carregando" } | { tipo: "codigo"; erro?: string } | { tipo: "ok"; html: string };

// Canal de avisos da equipe aberta (um por vez).
let fecharCanal: (() => void) | null = null;

const limpar = (v: string) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 16);

function AreaEquipe() {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });

  function sair() {
    fecharCanal?.();
    fecharCanal = null;
    localStorage.removeItem(CHAVE);
    delete window.ecsilabPonte;
    setEstado({ tipo: "codigo" });
  }

  async function abrir(codigo: string) {
    setEstado({ tipo: "carregando" });
    try {
      const resposta = await fetch("/api/simulador", {
        headers: { "x-codigo": codigo },
        cache: "no-store",
      });
      if (resposta.status === 403) {
        localStorage.removeItem(CHAVE);
        return setEstado({
          tipo: "codigo",
          erro: "Código não encontrado. Confira com o facilitador.",
        });
      }
      if (!resposta.ok)
        return setEstado({ tipo: "codigo", erro: "Não foi possível entrar. Tente de novo." });
      const html = await resposta.text();
      localStorage.setItem(CHAVE, codigo);
      fecharCanal?.();
      const { ponte, fechar } = criarPonteEquipe(codigo, sair);
      fecharCanal = fechar;
      window.ecsilabPonte = ponte;
      setEstado({ tipo: "ok", html });
    } catch {
      setEstado({ tipo: "codigo", erro: "Sem conexão. Tente de novo." });
    }
  }

  useEffect(() => {
    const daUrl = limpar(new URLSearchParams(window.location.search).get("c") ?? "");
    const salvo = limpar(localStorage.getItem(CHAVE) ?? "");
    if (daUrl) window.history.replaceState(null, "", "/torneio");
    const codigo = daUrl || salvo;
    if (codigo) void abrir(codigo);
    else setEstado({ tipo: "codigo" });
    return () => {
      fecharCanal?.();
      fecharCanal = null;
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
  if (estado.tipo === "codigo") return <Entrada erro={estado.erro} entrar={abrir} />;
  return (
    <iframe
      title="Torneio de Decisões · área da equipe"
      srcDoc={estado.html}
      className="fixed inset-0 h-full w-full border-0"
    />
  );
}

function Entrada({ erro, entrar }: { erro?: string | undefined; entrar: (c: string) => void }) {
  const [codigo, setCodigo] = useState("");

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (codigo.length >= 4) entrar(codigo);
  }

  return (
    <Tela fundo>
      <a
        href="/"
        aria-label="Écsilab, página inicial"
        className="fixed left-1/2 top-6 z-20 -translate-x-1/2"
      >
        <img src="/logo-ecsilab.png" alt="Écsilab" className="h-8 w-auto" />
      </a>
      <OvelhaPoeira pairar className="pointer-events-none absolute h-px w-px" />
      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-accent">
        Área da equipe
      </p>
      <h1 className="mt-2 text-3xl font-bold">Torneio de Decisões</h1>
      <p className="mt-2 text-paper/70">Digite o código da sua equipe, passado pelo facilitador.</p>
      <form onSubmit={enviar} className="mt-8 space-y-4 text-left">
        <label className="block text-sm">
          Código da equipe
          <input
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={codigo}
            onChange={(e) => setCodigo(limpar(e.target.value))}
            placeholder="Ex.: K7M2QX9P"
            className="mt-1 w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-center font-mono text-xl tracking-[0.3em] text-paper outline-none transition placeholder:text-paper/25 placeholder:tracking-normal focus:border-accent"
          />
        </label>
        {erro ? (
          <p role="alert" className="text-sm text-red-400">
            {erro}
          </p>
        ) : null}
        <button
          type="submit"
          className="btn-neon w-full rounded-lg bg-accent px-4 py-2.5 font-semibold text-ink"
        >
          Entrar
        </button>
      </form>
    </Tela>
  );
}
