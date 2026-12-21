import { civilDateSchema } from "@juntos/contracts";
import { AppShell } from "@/components/app-shell";
import { BootstrapUnavailable } from "@/components/bootstrap-unavailable";
import { AgendaBoard } from "@/components/agenda-board";
import { getBootstrap } from "@/lib/server/bootstrap";
import { redirect } from "next/navigation";

export default async function AgendaPage({ searchParams }: { searchParams?: Promise<{ dia?: string | string[] }> } = {}) {
  const state = await getBootstrap();
  if (state.status === "anonymous") redirect("/entrar");
  if (state.status === "needs-space") redirect("/comecar");
  if (state.status === "unavailable") return <BootstrapUnavailable retryHref="/agenda" />;
  const day = civilDateSchema.safeParse((await searchParams)?.dia).data;
  return (
    <AppShell currentPath="/agenda" user={state.bootstrap.user} space={state.bootstrap.space}>
      <AgendaBoard key={day} initialDate={day} />
    </AppShell>
  );
}
