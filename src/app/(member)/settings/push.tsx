"use client";

import { useEffect, useState, useTransition } from "react";
import { Notice } from "@/components/ui/controls";

function key(value: string) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")), (byte) => byte.charCodeAt(0));
}

export function PushSettings({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState("");
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let mounted = true;
    async function prepare() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setStatus("Push is unavailable here. On iPhone or iPad, open the app from your Home Screen.");
        return;
      }

      try {
        await navigator.serviceWorker.register("/sw.js");
        const worker = await navigator.serviceWorker.ready;
        const current = await worker.pushManager.getSubscription();
        if (mounted) {
          setSubscription(current);
          setRegistration(worker);
        }
      } catch {
        if (mounted) setStatus("Push could not start. Reload the app and try again.");
      }
    }

    void prepare();
    return () => { mounted = false; };
  }, []);

  function update(enabled: boolean) {
    if (!registration) return;

    // Some mobile browsers require subscribe() to run directly from the tap.
    const next = enabled && !subscription
      ? registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(publicKey) })
      : Promise.resolve(subscription);

    start(async () => {
      try {
        const current = await next;
        if (!current) {
          setStatus("Push is disabled on this device.");
          return;
        }

        // Retain the local subscription so a failed server save can be retried.
        setSubscription(current);
        const response = await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...current.toJSON(), enabled }),
        });
        if (!response.ok) throw new Error("Push preference could not be saved.");
        if (!enabled) {
          await current.unsubscribe();
          setSubscription(null);
        }
        setStatus(enabled ? "Push is enabled on this device." : "Push is disabled on this device.");
      } catch {
        setStatus("Could not update push. Check your browser’s notification settings and try again.");
      }
    });
  }

  return <div className="stack">
    <p className="muted">On iPhone or iPad, add the portal to your Home Screen from the Share menu, then open the installed app.</p>
    <div className="row">
      <button className="button primary" disabled={pending || !registration} onClick={() => update(true)}>Enable push</button>
      <button className="button secondary" disabled={pending || !registration || !subscription} onClick={() => update(false)}>Disable push</button>
    </div>
    <Notice text={status}/>
  </div>;
}
