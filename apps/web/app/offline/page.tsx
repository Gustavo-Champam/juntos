import Link from "next/link";

export default function OfflinePage() {
  return (
    <main className="identity-page">
      <section className="identity-card" aria-labelledby="offline-title">
        <p className="eyebrow">Sem conexão</p>
        <h1 id="offline-title">O Juntos está offline.</h1>
        <p>Assim que a internet voltar, abra novamente a página para sincronizar agenda, cardápio e compras.</p>
        <Link className="identity-action" href="/">Tentar novamente</Link>
      </section>
    </main>
  );
}
