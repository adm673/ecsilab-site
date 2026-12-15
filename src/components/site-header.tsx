import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { FlaskConical, Menu, X } from "lucide-react";

const idDe = (href: string) => href.split("#")[1] ?? "";

export const NAV: Array<{ href: string; label: string; pagina?: boolean; destaque?: boolean }> = [
  { href: "/", label: "Home", pagina: true },
  { href: "/mentes", label: "Mentes e Método", pagina: true },
  { href: "/#diagnostico", label: "Diagnóstico" },
  { href: "/solucoes", label: "Soluções", pagina: true },
  { href: "/x-club", label: "X-Club", pagina: true, destaque: true },
  { href: "/enterprise", label: "Enterprise", pagina: true, destaque: true },
  { href: "/#contato", label: "Contato" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [ativa, setAtiva] = useState("");
  const [progresso, setProgresso] = useState(0);
  const caminho = useRouterState({ select: (s) => s.location.pathname });

  // Destaca no menu a seção que está na tela.
  useEffect(() => {
    const ids = NAV.filter((n) => !n.pagina).map((n) => idDe(n.href));
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setAtiva(e.target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  // Barra de leitura: quanto da página já foi percorrido.
  useEffect(() => {
    let raf = 0;
    const calc = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgresso(max > 0 ? Math.min(1, window.scrollY / max) : 0);
      if (window.scrollY < 160) setAtiva(""); // no início da página, nenhum item fica destacado
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(calc);
    };
    calc();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <header className="sticky top-0 z-50 border-b border-white/5 bg-ink/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="/" aria-label="Écsilab, página inicial" className="flex items-center">
          <img src="/logo-ecsilab.png" alt="Écsilab" className="h-8 w-auto" />
        </a>

        <nav
          className="hidden items-center gap-4 whitespace-nowrap md:flex lg:gap-6"
          aria-label="Principal"
        >
          {NAV.map((item) => {
            const atual = item.pagina
              ? item.href === "/"
                ? caminho === "/" && ativa === "" // a Home só fica marcada enquanto nenhuma seção abaixo está em foco
                : caminho === item.href
              : ativa === idDe(item.href);
            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={atual ? (item.pagina ? "page" : "location") : undefined}
                className={
                  item.destaque
                    ? `rounded-full px-3.5 py-1.5 text-sm font-semibold transition hover:bg-accent hover:text-ink ${
                        atual ? "bg-accent text-ink" : "bg-accent/[0.14] text-accent"
                      }`
                    : `text-sm transition-colors hover:text-accent ${atual ? "text-accent" : "text-paper/80"}`
                }
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {/* Acesso ao simulador DECISION LAB (pede login). */}
          <a
            href="/decisionlab"
            className="hidden items-center gap-1.5 whitespace-nowrap rounded-lg border border-accent/60 px-3 py-2 text-xs font-bold tracking-[0.08em] text-accent transition hover:bg-accent hover:text-ink lg:inline-flex"
          >
            <FlaskConical size={15} aria-hidden="true" />
            DECISION LAB
          </a>
          <a
            href="/#contato"
            className="hidden btn-neon whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-ink xl:inline-block"
          >
            Agendar diagnóstico
          </a>
          <button
            type="button"
            className="rounded-md p-2 text-paper md:hidden"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-accent shadow-[0_0_12px_#fdca0a]"
        style={{ transform: `scaleX(${progresso})` }}
      />

      {open && (
        <nav className="border-t border-white/5 bg-ink px-4 py-4 md:hidden" aria-label="Menu móvel">
          <ul className="flex flex-col gap-1">
            {NAV.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={
                    item.pagina && caminho === item.href && (item.href !== "/" || ativa === "")
                      ? "page"
                      : undefined
                  }
                  className={`block rounded-md px-3 py-3 hover:bg-line ${
                    item.destaque ? "font-semibold text-accent" : "text-paper/90"
                  }`}
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li className="pt-2">
              <a
                href="/decisionlab"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center gap-2 rounded-md border border-accent/60 px-3 py-3 text-sm font-bold tracking-[0.08em] text-accent"
              >
                <FlaskConical size={16} aria-hidden="true" />
                DECISION LAB
              </a>
            </li>
            <li className="pt-2">
              <a
                href="/#contato"
                onClick={() => setOpen(false)}
                className="block rounded-md bg-accent px-3 py-3 text-center font-semibold text-ink"
              >
                Agendar diagnóstico
              </a>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
