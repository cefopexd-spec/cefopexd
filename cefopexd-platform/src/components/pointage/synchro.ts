"use client";

import { pointerDiffere } from "@/app/pointage/actions";
import { synchroniser } from "@/lib/pointage-local";

/* Envoie au centre les pointages faits sans Internet sur ce téléphone */
export const synchroniserMaintenant = (uid: string) =>
  synchroniser(uid, async (p) => {
    const r = await pointerDiffere(p.id, p.jeton, p.moment, p.lat, p.lng, p.appareil);
    return { ok: r.ok, erreur: r.erreur, attendre: r.attendre };
  });
