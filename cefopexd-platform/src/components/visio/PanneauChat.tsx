"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { useChat } from "@livekit/components-react";
import { Send } from "lucide-react";

/* Discussion écrite pendant la session (messages en direct, non conservés) */
export default function PanneauChat({ chat, actif, moi }: { chat: ReturnType<typeof useChat>; actif: boolean; moi: string }) {
  const [texte, setTexte] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [chat.chatMessages.length]);

  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    const m = texte.trim();
    if (!m) return;
    setTexte("");
    await chat.send(m).catch(() => setTexte(m));
  };

  return (
    <div className="vz-chat">
      <div className="vz-chat-list">
        {chat.chatMessages.length === 0 && <p className="vz-empty">Les messages de la session apparaissent ici. Ils ne sont pas conservés après la session.</p>}
        {chat.chatMessages.map((m) => {
          const mien = m.from?.identity === moi;
          return (
            <div key={m.id} className={`vz-msg ${mien ? "is-mine" : ""}`}>
              {!mien && <strong>{m.from?.name || "Participant"}{m.from?.attributes?.role === "animateur" ? " · animateur" : ""}</strong>}
              <p>{m.message}</p>
              <time>{new Date(m.timestamp).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>
            </div>
          );
        })}
        <div ref={fin} />
      </div>
      {actif ? (
        <form className="vz-chat-form" onSubmit={envoyer}>
          <input value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Écrire à tout le monde…" maxLength={1000} aria-label="Message" />
          <button type="submit" disabled={!texte.trim() || chat.isSending} aria-label="Envoyer"><Send size={16} /></button>
        </form>
      ) : (
        <p className="vz-empty">L&#39;animateur a réservé la discussion aux animateurs.</p>
      )}
    </div>
  );
}
