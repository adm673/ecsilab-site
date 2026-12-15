import { createFileRoute } from "@tanstack/react-router";
import { FolderOpen, LogOut, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { OvelhaPoeira } from "@/components/ovelha-poeira";
import { Login, Tela } from "@/components/portal-acesso";
import { portal, sair } from "@/lib/portal";
import {
  apagarTorneio,
  criarPonteFacilitador,
  criarTorneio,
  listarTorneios,
  renomearTorneio,
  type TorneioResumo,
} from "@/lib/torneio";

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
      setEstado({ tipo: "ok", html: await resposta.text() });
    } catch {
      setEstado({ tipo: "erro" });
    }
  }

  useEffect(() => {
    void carregar();
    const sub = portal?.auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_IN" || evento === "SIGNED_OUT") void carregar();
    });
    return () => sub?.data.subscription.unsubscribe();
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
  return <Torneios html={estado.html} />;
}

const ULTIMO = "ecsilab-simulador-ultimo";

/** Lista de torneios: cada workshop tem o seu, com códigos próprios. */
function Torneios({ html }: { html: string }) {
  const [lista, setLista] = useState<TorneioResumo[] | null>(null);
  const [aberto, setAberto] = useState<{ id: string; nome: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const fecharPonte = useRef<(() => void) | null>(null);

  async function recarregar() {
    const l = await listarTorneios();
    if (!l) setAviso("Não foi possível carregar os torneios. Tente de novo.");
    setLista(l ?? []);
  }

  function abrir(t: { id: string; nome: string }) {
    fecharPonte.current?.();
    // O simulador lê e grava o torneio no banco por esta ponte (mesma origem do iframe).
    const { ponte, fechar } = criarPonteFacilitador(t, () => {
      fecharPonte.current?.();
      fecharPonte.current = null;
      delete window.ecsilabPonte;
      setAberto(null);
      void recarregar();
    });
    window.ecsilabPonte = ponte;
    fecharPonte.current = fechar;
    localStorage.setItem(ULTIMO, t.id);
    setAberto(t);
  }

  useEffect(() => {
    void recarregar();
    return () => {
      fecharPonte.current?.();
      delete window.ecsilabPonte;
    };
  }, []);

  if (aberto) {
    return (
      <iframe
        key={aberto.id}
        title={`Torneio de Decisões · ${aberto.nome}`}
        srcDoc={html}
        className="fixed inset-0 h-full w-full border-0"
      />
    );
  }
  return (
    <ListaTorneios
      lista={lista}
      aviso={aviso}
      abrir={abrir}
      recarregar={recarregar}
      setAviso={setAviso}
    />
  );
}

function quando(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function ListaTorneios({
  lista,
  aviso,
  abrir,
  recarregar,
  setAviso,
}: {
  lista: TorneioResumo[] | null;
  aviso: string | null;
  abrir: (t: { id: string; nome: string }) => void;
  recarregar: () => Promise<void>;
  setAviso: (v: string | null) => void;
}) {
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [apagando, setApagando] = useState<string | null>(null);
  const ultimo = typeof window !== "undefined" ? localStorage.getItem(ULTIMO) : null;

  async function criar(e: FormEvent) {
    e.preventDefault();
    setCriando(true);
    const n = nome.trim() || `Torneio ${new Date().toLocaleDateString("pt-BR")}`;
    const id = await criarTorneio(n);
    setCriando(false);
    if (!id) return setAviso("Não foi possível criar o torneio.");
    setNome("");
    abrir({ id, nome: n });
  }

  async function renomear(e: FormEvent, id: string) {
    e.preventDefault();
    if (!(await renomearTorneio(id, novoNome))) setAviso("Não foi possível renomear.");
    setEditando(null);
    await recarregar();
  }

  async function apagar(t: TorneioResumo) {
    if (apagando !== t.id) return setApagando(t.id);
    setApagando(null);
    if (!(await apagarTorneio(t.id))) setAviso("Não foi possível apagar.");
    else setAviso(`${t.nome} apagado, com os códigos e as decisões das equipes.`);
    await recarregar();
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-white/5 bg-ink/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <a href="/" aria-label="Écsilab, página inicial">
            <img src="/logo-ecsilab.png" alt="Écsilab" className="h-8 w-auto" />
          </a>
          <button
            onClick={() => void sair()}
            className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm text-paper/80 transition hover:border-accent hover:text-accent"
          >
            <LogOut size={15} aria-hidden="true" />
            Sair
          </button>
        </div>
      </header>
      <main className="relative mx-auto max-w-5xl px-4 pb-16 pt-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent">Simulador</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Torneios de Decisões</h1>
        <p className="mt-2 max-w-2xl text-paper/70">
          Cada workshop tem o seu torneio, com equipes, códigos de acesso e resultados próprios.
          Dois facilitadores podem conduzir torneios diferentes ao mesmo tempo.
        </p>

        <form
          onSubmit={criar}
          className="mt-8 flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:flex-row sm:items-end"
        >
          <label className="flex-1 text-sm">
            Nome do novo torneio
            <input
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              maxLength={80}
              placeholder="Ex.: Workshop Callim · 12/01"
              className="mt-1 w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-paper outline-none transition focus:border-accent"
            />
          </label>
          <button
            type="submit"
            disabled={criando}
            className="btn-neon inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 font-semibold text-ink disabled:opacity-60"
          >
            <Plus size={17} aria-hidden="true" />
            {criando ? "Criando…" : "Criar e abrir"}
          </button>
        </form>

        {aviso ? (
          <p role="status" className="mt-4 text-sm text-paper/80">
            {aviso}
          </p>
        ) : null}

        <section className="mt-8 space-y-3" aria-label="Torneios">
          {lista === null ? (
            <p className="text-paper/60">Carregando…</p>
          ) : lista.length === 0 ? (
            <p className="rounded-2xl border border-white/10 p-8 text-center text-paper/70">
              Nenhum torneio ainda. Crie o primeiro acima.
            </p>
          ) : (
            lista.map((t) => (
              <article
                key={t.id}
                className={`flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
                  t.id === ultimo
                    ? "border-accent/60 bg-accent/[0.05]"
                    : "border-white/10 bg-white/[0.02]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  {editando === t.id ? (
                    <form onSubmit={(e) => void renomear(e, t.id)} className="flex gap-2">
                      <input
                        autoFocus
                        value={novoNome}
                        maxLength={80}
                        onChange={(e) => setNovoNome(e.target.value)}
                        aria-label="Novo nome"
                        className="w-full rounded-lg border border-line bg-white/[0.03] px-3 py-1.5 text-paper outline-none focus:border-accent"
                      />
                      <button className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-ink">
                        Salvar
                      </button>
                    </form>
                  ) : (
                    <h2 className="truncate text-lg font-bold">{t.nome}</h2>
                  )}
                  <p className="mt-1 text-sm text-paper/60">
                    {t.trimestres
                      ? t.trimestre >= t.trimestres
                        ? "Encerrado"
                        : `Trimestre ${t.trimestre + 1} de ${t.trimestres}`
                      : "Ainda não configurado"}
                    {t.equipes ? ` · ${t.equipes} equipes` : ""} · atualizado em{" "}
                    {quando(t.atualizadoEm)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => abrir({ id: t.id, nome: t.nome })}
                    className="inline-flex items-center gap-2 rounded-lg bg-accent px-3.5 py-1.5 text-sm font-semibold text-ink"
                  >
                    <FolderOpen size={15} aria-hidden="true" />
                    Abrir
                  </button>
                  <button
                    onClick={() => {
                      setEditando(t.id);
                      setNovoNome(t.nome);
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm text-paper/80 hover:border-accent hover:text-accent"
                  >
                    <Pencil size={14} aria-hidden="true" />
                    Renomear
                  </button>
                  <button
                    onClick={() => void apagar(t)}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                      apagando === t.id
                        ? "border-red-400 text-red-300"
                        : "border-line text-paper/80 hover:border-red-400 hover:text-red-300"
                    }`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {apagando === t.id ? "Confirmar: apagar tudo" : "Apagar"}
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
      </main>
    </>
  );
}
