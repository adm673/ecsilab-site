import { useState, type FormEvent, type ReactNode } from "react";

import { OvelhaPoeira } from "@/components/ovelha-poeira";
import { entrar } from "@/lib/portal";

// Peças comuns das áreas com login (área do cliente e simulador).

export function FundoOvelha() {
  return (
    <div
      className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <img
        src="/ovelha-preta.png"
        alt=""
        className="w-[min(100%,720px)] max-w-none select-none opacity-70"
      />
    </div>
  );
}

export function Tela({ children, fundo = false }: { children: ReactNode; fundo?: boolean }) {
  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 text-center">
      <div className="tech-grid pointer-events-none absolute inset-0" aria-hidden="true" />
      {fundo ? <FundoOvelha /> : null}
      <div className="relative z-10 w-full max-w-md">{children}</div>
    </main>
  );
}

export function Login({
  rotulo,
  titulo,
  descricao,
  poeira = true,
}: {
  rotulo: string;
  titulo: string;
  descricao: string;
  poeira?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(await entrar(email, senha));
    setEnviando(false);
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
      {/* Antes do login a poeira só paira, esperando para formar a ovelha depois de entrar. */}
      {poeira ? <OvelhaPoeira pairar className="pointer-events-none absolute h-px w-px" /> : null}
      <p className="mt-2 text-xs font-semibold uppercase tracking-[0.22em] text-accent">{rotulo}</p>
      <h1 className="mt-2 text-3xl font-bold">{titulo}</h1>
      <p className="mt-2 text-paper/70">{descricao}</p>
      <form onSubmit={enviar} className="mt-8 space-y-4 text-left">
        <label className="block text-sm">
          E-mail
          <input
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-paper outline-none transition focus:border-accent"
          />
        </label>
        <label className="block text-sm">
          Senha
          <input
            type="password"
            required
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="mt-1 w-full rounded-lg border border-line bg-white/[0.03] px-3 py-2.5 text-paper outline-none transition focus:border-accent"
          />
        </label>
        {erro ? (
          <p role="alert" className="text-sm text-red-400">
            {erro}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={enviando}
          className="btn-neon w-full rounded-lg bg-accent px-4 py-2.5 font-semibold text-ink disabled:opacity-60"
        >
          {enviando ? "Entrando…" : "Entrar"}
        </button>
      </form>
    </Tela>
  );
}
