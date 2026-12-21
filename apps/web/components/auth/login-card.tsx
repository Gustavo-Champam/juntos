import { CalendarDays, CookingPot, LockKeyhole, ShoppingBasket } from "lucide-react";

function loginMessage(error: string) {
  switch (error) {
    case "cancelado": return "Você cancelou o login. Quando quiser, tente de novo.";
    case "tentativa": return "Esta tentativa de login não é mais válida. Entre novamente nesta aba.";
    case "indisponivel": return "O login com Google está indisponível agora. Tente mais tarde.";
    default: return "Não foi possível concluir o login com Google. Tente novamente.";
  }
}

export function LoginCard({ error, resume = false }: { error?: string; resume?: boolean }) {
  return (
    <section className="identity-card login-card" aria-labelledby="login-title">
      <p className="eyebrow">Juntos</p>
      <h1 id="login-title">A rotina de vocês em um só lugar.</h1>
      <ul className="login-features">
        <li><CalendarDays aria-hidden="true" /> Agenda</li>
        <li><CookingPot aria-hidden="true" /> Cardápio</li>
        <li><ShoppingBasket aria-hidden="true" /> Compras</li>
      </ul>
      {error && <div className="login-alert" role="alert">{loginMessage(error)}</div>}
      <a className="identity-action" href={resume ? "/api/auth/google/start?returnTo=%2Fconvite%3Fretomar%3D1" : "/api/auth/google/start"}>
        <span className="google-mark" aria-hidden="true">G</span>
        Continuar com Google
      </a>
      <p className="identity-note">
        <LockKeyhole size={15} aria-hidden="true" />
        Cada pessoa entra com a própria conta do Google.
      </p>
    </section>
  );
}
