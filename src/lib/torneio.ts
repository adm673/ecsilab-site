// Ponte entre o simulador (HTML num iframe) e o banco.
// - Facilitador (/decisionlab): logado no portal; escolhe um torneio e lê e grava esse torneio
//   (regra no banco, RLS).
// - Equipe (/decisionlab-participante): sem conta; só fala com as funções simulador_painel e simulador_enviar,
//   que conferem o código da equipe e devolvem apenas o que ela pode ver.
// - Avisos instantâneos (Supabase Realtime, canal de broadcast do torneio): só "atualizou" e
//   "enviou", sem dados. Quem recebe busca os dados pelo caminho normal, com as mesmas regras.

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

import { portal } from "@/lib/portal";
import { supabase } from "@/lib/supabase";

export type Publicacao = {
  estado: unknown;
  publico: unknown;
  aberto: number | null;
  privados: Record<string, unknown>;
};

export type DecisaoRecebida = { equipe: string; decisao: Record<string, unknown>; em: string };

export type TorneioResumo = {
  id: string;
  nome: string;
  criadoEm: string;
  atualizadoEm: string;
  equipes: number;
  trimestre: number;
  trimestres: number;
};

type Aviso = "atualizou" | "enviou";

export type PonteFacilitador = {
  modo: "facilitador";
  torneio: { id: string; nome: string };
  carregar: () => Promise<unknown | null>;
  salvar: (p: Publicacao) => Promise<boolean>;
  codigos: () => Promise<Record<string, string>>;
  novosCodigos: () => Promise<boolean>;
  decisoes: (trimestre: number) => Promise<DecisaoRecebida[]>;
  limparDecisoes: () => Promise<void>;
  ouvir: (cb: (aviso: Aviso) => void) => void;
  avisar: (aviso: Aviso) => void;
  voltar: () => void;
  enderecoEquipes: string;
};

export type PonteEquipe = {
  modo: "equipe";
  painel: () => Promise<unknown | null>;
  enviar: (
    trimestre: number,
    decisao: Record<string, unknown>,
  ) => Promise<{ ok: boolean; erro?: string; em?: string }>;
  ouvir: (cb: (aviso: Aviso) => void) => void;
  avisar: (aviso: Aviso) => void;
  sair: () => void;
};

declare global {
  interface Window {
    ecsilabPonte?: PonteFacilitador | PonteEquipe;
  }
}

/** Canal de avisos de um torneio. Se o Realtime falhar, o simulador segue com a consulta periódica. */
function canal(cliente: SupabaseClient | null) {
  let ch: RealtimeChannel | null = null;
  let id: string | null = null;
  const ouvintes: ((a: Aviso) => void)[] = [];
  return {
    abrir(torneio: string) {
      if (!cliente || id === torneio) return;
      if (ch) void cliente.removeChannel(ch);
      id = torneio;
      ch = cliente
        .channel(`torneio-${torneio}`, { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "aviso" }, (m) => {
          const a = (m["payload"] as { a?: unknown } | undefined)?.a;
          if (a === "atualizou" || a === "enviou") ouvintes.forEach((cb) => cb(a));
        })
        .subscribe();
    },
    ouvir(cb: (a: Aviso) => void) {
      ouvintes.push(cb);
    },
    avisar(a: Aviso) {
      void ch?.send({ type: "broadcast", event: "aviso", payload: { a } });
    },
    fechar() {
      if (cliente && ch) void cliente.removeChannel(ch);
      ch = null;
      id = null;
    },
  };
}

export async function listarTorneios(): Promise<TorneioResumo[] | null> {
  if (!portal) return null;
  const { data, error } = await portal
    .from("simulador_torneios")
    .select("id, nome, criado_em, atualizado_em, publico")
    .order("atualizado_em", { ascending: false });
  if (error) return null;
  return (data ?? []).map((t) => {
    const pub = (t.publico ?? {}) as { k?: number; cfg?: { teams?: unknown[]; nq?: number } };
    return {
      id: t.id as string,
      nome: t.nome as string,
      criadoEm: t.criado_em as string,
      atualizadoEm: t.atualizado_em as string,
      equipes: pub.cfg?.teams?.length ?? 0,
      trimestre: pub.k ?? 0,
      trimestres: pub.cfg?.nq ?? 0,
    };
  });
}

export async function criarTorneio(nome: string): Promise<string | null> {
  if (!portal) return null;
  const { data, error } = await portal
    .from("simulador_torneios")
    .insert({ nome: nome.trim().slice(0, 80) || "Torneio" })
    .select("id")
    .single();
  return error ? null : (data.id as string);
}

export async function renomearTorneio(id: string, nome: string): Promise<boolean> {
  if (!portal) return false;
  const { error } = await portal
    .from("simulador_torneios")
    .update({ nome: nome.trim().slice(0, 80) || "Torneio" })
    .eq("id", id);
  return !error;
}

export async function apagarTorneio(id: string): Promise<boolean> {
  if (!portal) return false;
  const { error } = await portal.from("simulador_torneios").delete().eq("id", id);
  return !error;
}

export function criarPonteFacilitador(
  torneio: { id: string; nome: string },
  voltar: () => void,
): { ponte: PonteFacilitador; fechar: () => void } {
  const id = torneio.id;
  let fila: Promise<unknown> = Promise.resolve();
  const avisos = canal(portal);
  avisos.abrir(id);

  async function gravar(p: Publicacao): Promise<boolean> {
    if (!portal) return false;
    const t = await portal
      .from("simulador_torneios")
      .update({ estado: p.estado, publico: p.publico, trimestre_aberto: p.aberto })
      .eq("id", id);
    if (t.error) return false;
    const ids = Object.keys(p.privados);
    if (ids.length) {
      const e = await portal.from("simulador_equipes").upsert(
        ids.map((equipe_id) => ({ torneio_id: id, equipe_id, privado: p.privados[equipe_id] })),
        { onConflict: "torneio_id,equipe_id" },
      );
      if (e.error) return false;
      await portal
        .from("simulador_equipes")
        .delete()
        .eq("torneio_id", id)
        .not("equipe_id", "in", `(${ids.map((x) => `"${x.replace(/"/g, "")}"`).join(",")})`);
    }
    avisos.avisar("atualizou");
    return true;
  }

  const ponte: PonteFacilitador = {
    modo: "facilitador",
    torneio,
    enderecoEquipes: `${window.location.origin}/decisionlab-participante`,
    async carregar() {
      if (!portal) return null;
      const { data, error } = await portal
        .from("simulador_torneios")
        .select("estado")
        .eq("id", id)
        .single();
      // Erro de rede é diferente de torneio vazio: o simulador não pode gravar por cima.
      if (error) throw new Error(error.message);
      const estado = data?.estado as { cfg?: unknown } | undefined;
      return estado && estado.cfg ? estado : null;
    },
    salvar(p) {
      // Uma gravação por vez, na ordem em que foram pedidas.
      const vez = fila.then(() => gravar(p)).catch(() => false);
      fila = vez;
      return vez;
    },
    async codigos() {
      if (!portal) return {};
      await fila;
      const { data } = await portal
        .from("simulador_equipes")
        .select("equipe_id, codigo")
        .eq("torneio_id", id);
      return Object.fromEntries(
        (data ?? []).map((r) => [r.equipe_id as string, r.codigo as string]),
      );
    },
    async novosCodigos() {
      if (!portal) return false;
      await fila;
      const { error } = await portal.rpc("simulador_novos_codigos", { p_torneio: id });
      if (!error) avisos.avisar("atualizou");
      return !error;
    },
    async decisoes(trimestre) {
      if (!portal) return [];
      const { data } = await portal
        .from("simulador_decisoes")
        .select("equipe_id, decisao, enviado_em")
        .eq("torneio_id", id)
        .eq("trimestre", trimestre);
      return (data ?? []).map((r) => ({
        equipe: r.equipe_id as string,
        decisao: r.decisao as Record<string, unknown>,
        em: r.enviado_em as string,
      }));
    },
    async limparDecisoes() {
      if (!portal) return;
      await fila;
      await portal.from("simulador_decisoes").delete().eq("torneio_id", id);
    },
    ouvir: (cb) => avisos.ouvir(cb),
    avisar: (a) => avisos.avisar(a),
    voltar,
  };
  return { ponte, fechar: () => avisos.fechar() };
}

export async function painelDaEquipe(codigo: string): Promise<unknown | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("simulador_painel", { p_codigo: codigo });
  return error ? null : (data as unknown);
}

export function criarPonteEquipe(
  codigo: string,
  sair: () => void,
): { ponte: PonteEquipe; fechar: () => void } {
  const avisos = canal(supabase);
  const ponte: PonteEquipe = {
    modo: "equipe",
    async painel() {
      const p = await painelDaEquipe(codigo);
      const torneio = (p as { torneio?: unknown } | null)?.torneio;
      if (typeof torneio === "string") avisos.abrir(torneio);
      return p;
    },
    async enviar(trimestre, decisao) {
      if (!supabase) return { ok: false, erro: "indisponivel" };
      const { data, error } = await supabase.rpc("simulador_enviar", {
        p_codigo: codigo,
        p_trimestre: trimestre,
        p_decisao: decisao,
      });
      if (error || !data) return { ok: false, erro: "rede" };
      const r = data as { ok: boolean; erro?: string; em?: string };
      if (r.ok) avisos.avisar("enviou");
      return r;
    },
    ouvir: (cb) => avisos.ouvir(cb),
    avisar: (a) => avisos.avisar(a),
    sair,
  };
  return { ponte, fechar: () => avisos.fechar() };
}
