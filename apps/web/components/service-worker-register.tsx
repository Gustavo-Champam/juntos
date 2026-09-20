"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    const update = () => {
      if (document.visibilityState === "visible") void registration?.update();
    };

    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((value) => {
      registration = value;
      void value.update();
    }).catch(() => undefined);

    const timer = window.setInterval(update, 30 * 60 * 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return null;
}
