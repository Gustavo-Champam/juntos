import Link from "next/link";

export default function NotFound() {
  return (
    <main className="identity-page">
      <section className="identity-card" aria-labelledby="not-found-title">
        <p className="eyebrow">Página não encontrada</p>
        <h1 id="not-found-title">Esse caminho não existe por aqui.</h1>
        <p>Voltem para o início e continuem organizando a rotina de vocês.</p>
        <Link className="identity-action" href="/">Ir para o início</Link>
      </section>
    </main>
  );
}
