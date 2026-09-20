"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="identity-page">
      <section className="identity-card bootstrap-unavailable" role="alert" aria-labelledby="global-error-title">
        <p className="eyebrow">Algo saiu do ritmo</p>
        <h1 id="global-error-title">Não foi possível abrir esta parte do Juntos.</h1>
        <p>Vocês podem tentar novamente sem perder o que já foi salvo.</p>
        <button className="identity-action" type="button" onClick={reset}>Tentar novamente</button>
      </section>
    </main>
  );
}
