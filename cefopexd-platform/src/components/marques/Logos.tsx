import { useId } from "react";

/* =============================================
   LOGOS DES LOGICIELS DU CEFOPEXD (dessinés, sans image extérieure)
   CeFoPExD Chat : bulle de discussion aux trois points du logo
   CeFoPExD Visio : caméra portant l'étoile du centre + point « en direct »
   ============================================= */
type P = { taille?: number; className?: string };

export function LogoCefoChat({ taille = 32, className }: P) {
  const id = useId();
  return (
    <svg width={taille} height={taille} viewBox="0 0 64 64" className={className} role="img" aria-label="CeFoPExD Chat">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B22D6" /><stop offset="1" stopColor="#050B47" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <path d="M14 18c0-3.3 2.7-6 6-6h24c3.3 0 6 2.7 6 6v17c0 3.3-2.7 6-6 6H29l-9 8v-8c-3.3 0-6-2.7-6-6z" fill="#fff" />
      <circle cx="23" cy="26.5" r="3.4" fill="#22C003" />
      <circle cx="32" cy="26.5" r="3.4" fill="#F82303" />
      <circle cx="41" cy="26.5" r="3.4" fill="#FDA603" />
    </svg>
  );
}

export function LogoCefoLive({ taille = 32, className }: P) {
  const id = useId();
  return (
    <svg width={taille} height={taille} viewBox="0 0 64 64" className={className} role="img" aria-label="CeFoPExD Visio">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B22D6" /><stop offset="1" stopColor="#050B47" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <rect x="9" y="19" width="34" height="27" rx="7" fill="#fff" />
      <path d="M44 29l9-5.5c1-.6 2 .1 2 1.2v14.6c0 1.1-1 1.8-2 1.2L44 35z" fill="#fff" />
      <path d="M26 25.5l1.8 5.2 5.2 1.8-5.2 1.8L26 39.5l-1.8-5.2-5.2-1.8 5.2-1.8z" fill="#F82303" />
      <circle cx="51" cy="14" r="5" fill="#F82303" stroke="#fff" strokeWidth="2" />
    </svg>
  );
}

export function LogoCefoCampus({ taille = 32, className }: P) {
  const id = useId();
  return (
    <svg width={taille} height={taille} viewBox="0 0 64 64" className={className} role="img" aria-label="CeFoPExD Campus">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0B22D6" /><stop offset="1" stopColor="#050B47" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${id})`} />
      <path d="M32 14L8 25l24 11 24-11z" fill="#fff" />
      <path d="M17 31v9c0 4 7 8 15 8s15-4 15-8v-9l-15 7z" fill="#fff" />
      <path d="M53 26v13" stroke="#FDA603" strokeWidth="3" strokeLinecap="round" />
      <circle cx="53" cy="41" r="3" fill="#FDA603" />
      <circle cx="32" cy="25" r="3" fill="#F82303" />
    </svg>
  );
}
