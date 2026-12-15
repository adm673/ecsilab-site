import { createFileRoute, redirect } from "@tanstack/react-router";

// Endereço antigo das equipes: agora é /decisionlab-participante (o código ?c= vai junto).
export const Route = createFileRoute("/torneio")({
  beforeLoad: ({ location }) => {
    throw redirect({ href: `/decisionlab-participante${location.searchStr}`, statusCode: 301 });
  },
});
