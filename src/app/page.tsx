import Link from "next/link";

export default function Home() {
  return (
    <main className="shell hero">
      <p className="eyebrow">DEVELOPMENT PREVIEW</p>
      <h1>A thoughtful assistant for your WhatsApp conversations.</h1>
      <p className="lead">Connect through the official WhatsApp Business Cloud API, review AI-drafted replies, and stay in control.</p>
      <div className="actions"><Link className="button" href="/login">Sign in</Link><Link className="button secondary" href="/signup">Create account</Link></div>
      <p className="note">Not connected to WhatsApp until you configure Meta and Supabase credentials. Replies require approval by default.</p>
    </main>
  );
}
