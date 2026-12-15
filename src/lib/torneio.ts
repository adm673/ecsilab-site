// Ponte entre o simulador (HTML num iframe) e o banco.
// - Facilitador (/simulador): logado no portal; lê e grava o torneio inteiro (regra no banco, RLS).
// - Equipe (/torneio): sem conta; só fala com as funções simulador_painel e simulador_enviar,
//   que conferem o código da equipe e devolvem apenas o que ela pode ver.

import { portal } from "@/lib/portal";
import { supabase } from "@/lib/supabase";

export type Publicacao = {
  estado: unknown;
  publico: unknown;
  aberto: number | null;
  privados: Record<string, unknown>;
};

export type DecisaoRecebida = { equipe: string; decisao: Record<string, unknown>; em: string };

export type PonteFacilitador = {
  modo: "facilitador";
  carregar: () => Promise<unknown | null>;
  salvar: (p: Publicacao) => Promise<boolean>;
  codigos: () => Promise<Record<string, string>>;
  decisoes: (trimestre: number) => Promise<DecisaoRecebida[]>;
  limparDecisoes: () => Promise<void>;
  enderecoEquipes: string;
};

export type PonteEquipe = {
  modo: "equipe";
  painel: () => Promise<unknown | null>;
  enviar: (
    trimestre: number,
    decisao: Record<string, unknown>,
  ) => Promise<{ ok: boolean; erro?: string; em?: string }>;
  sair: () => void;
};

declare global {
  interface Window {
    ecsilabPonte?: PonteFacilitador | PonteEquipe;
  }
}

export function criarPonteFacilitador(): PonteFacilitador {
  let torneioId: string | null = null;
  let fila: Promise<unknown> = Promise.resolve();

  async function garantirTorneio(): Promise<string | null> {
    if (torneioId || !portal) return torneioId;
    const { data } = await portal
      .from("simulador_torneios")
      .select("id")
      .order("atualizado_em", { ascending: false })
      .limit(1);
    if (data && data[0]) return (torneioId = data[0].id as string);
    const novo = await portal.from("simulador_torneios").insert({}).select("id").single();
    return (torneioId = (novo.data?.id as string | undefined) ?? null);
  }

  async function gravar(p: Publicacao): Promise<boolean> {
    if (!portal) return false;
    const id = await garantirTorneio();
    if (!id) return false;
    const t = await portal
      .from("simulador_torneios")
      .update({
        estado: p.estado,
        publico: p.publico,
        trimestre_aberto: p.aberto,
        atualizado_em: new Date().toISOString(),
      })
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
    return true;
  }

  return {
    modo: "facilitador",
    enderecoEquipes: `${window.location.origin}/torneio`,
    async carregar() {
      if (!portal) return null;
      const id = await garantirTorneio();
      if (!id) return null;
      const { data } = await portal
        .from("simulador_torneios")
        .select("estado")
        .eq("id", id)
        .single();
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
      const id = await garantirTorneio();
      if (!id) return {};
      const { data } = await portal
        .from("simulador_equipes")
        .select("equipe_id, codigo")
        .eq("torneio_id", id);
      return Object.fromEntries(
        (data ?? []).map((r) => [r.equipe_id as string, r.codigo as string]),
      );
    },
    async decisoes(trimestre) {
      if (!portal) return [];
      const id = await garantirTorneio();
      if (!id) return [];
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
      const id = await garantirTorneio();
      if (id) await portal.from("simulador_decisoes").delete().eq("torneio_id", id);
    },
  };
}

export async function painelDaEquipe(codigo: string): Promise<unknown | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("simulador_painel", { p_codigo: codigo });
  return error ? null : (data as unknown);
}

export function criarPonteEquipe(codigo: string, sair: () => void): PonteEquipe {
  return {
    modo: "equipe",
    painel: () => painelDaEquipe(codigo),
    async enviar(trimestre, decisao) {
      if (!supabase) return { ok: false, erro: "indisponivel" };
      const { data, error } = await supabase.rpc("simulador_enviar", {
        p_codigo: codigo,
        p_trimestre: trimestre,
        p_decisao: decisao,
      });
      if (error || !data) return { ok: false, erro: "rede" };
      return data as { ok: boolean; erro?: string; em?: string };
    },
    sair,
  };
}
