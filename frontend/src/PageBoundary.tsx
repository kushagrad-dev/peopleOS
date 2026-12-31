import { Component, type ReactNode, useEffect, useState } from "react";

export class PageBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section
        role="alert"
        className="m-6 rounded-xl border border-slate-300 bg-white p-6 text-slate-900"
      >
        <h2 className="text-lg font-semibold">This page could not open</h2>
        <p className="my-3 text-sm">
          Reload to get the current version. Check the latest records before
          repeating a change.
        </p>
        <button
          className="font-medium text-indigo-700"
          onClick={() => window.location.reload()}
        >
          Reload page
        </button>
      </section>
    );
  }
}
export function NetworkNotice() {
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    function update() {
      setOffline(!navigator.onLine);
    }
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return offline ? (
    <p
      role="alert"
      className="sticky top-0 z-40 bg-amber-100 text-amber-950 p-3 text-center text-sm"
    >
      You’re offline. Changes can’t be saved. Check your connection and retry.
    </p>
  ) : null;
}
