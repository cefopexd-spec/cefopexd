"use client";

import { useEffect, useState } from "react";
import { MonitorDown } from "lucide-react";

/* Propose d'ouvrir l'invitation dans l'application CeFoPExD Visio installée (Windows, Linux) */
export default function OuvrirDansApp({ code }: { code: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    const ordinateur = !/android|iphone|ipad|ipod|mobile/i.test(ua) && !/CeFoPExDLive/i.test(ua);
    const t = window.setTimeout(() => setVisible(ordinateur), 0);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <a href={`cefopexd-live://rejoindre?code=${encodeURIComponent(code)}`} className="lv-ouvrir-app">
      <MonitorDown size={17} /> Ouvrir dans l&#39;application CeFoPExD Visio
    </a>
  );
}
