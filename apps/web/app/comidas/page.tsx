import { civilDateSchema } from "@juntos/contracts";
import { AppShell } from "@/components/app-shell";
import { BootstrapUnavailable } from "@/components/bootstrap-unavailable";
import { MealsPlanner } from "@/components/meals-planner";
import { getBootstrap } from "@/lib/server/bootstrap";
import { redirect } from "next/navigation";

export default async function MealsPage({ searchParams }: { searchParams?: Promise<{ dia?: string | string[] }> } = {}) {
  const state = await getBootstrap();
  if (state.status === "anonymous") redirect("/entrar");
  if (state.status === "needs-space") redirect("/comecar");
  if (state.status === "unavailable") return <BootstrapUnavailable retryHref="/comidas" />;
  const day = civilDateSchema.safeParse((await searchParams)?.dia).data;
  return (
    <AppShell currentPath="/comidas" user={state.bootstrap.user} space={state.bootstrap.space}>
      <MealsPlanner key={day} initialDate={day} />
    </AppShell>
  );
}
