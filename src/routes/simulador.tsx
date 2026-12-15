import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo do facilitador: agora é /decisionlab.
export const Route = createFileRoute("/simulador")({
  beforeLoad: () => {
    throw redirect({ href: "/decisionlab", statusCode: 301 });
  },
});
