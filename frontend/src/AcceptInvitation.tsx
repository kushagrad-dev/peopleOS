import * as motion from "framer-motion/m";
import { useMotionEffects } from "./lib/motion";
import { useState } from "react";
import axios from "axios";
import api from "./lib/api";

type RegisteredUser = { tenantId: string; email: string };
type Props = {
  onBack: () => void;
  onRegistered: (user: RegisteredUser) => void;
};

export default function AcceptInvitation({ onBack, onRegistered }: Props) {
  const { press, reveal } = useMotionEffects();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [registered, setRegistered] = useState<RegisteredUser | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await api.post<{ user: RegisteredUser }>(
        "/auth/register",
        { invitationToken: token.trim(), password },
      );
      setRegistered(response.data.user);
      setToken("");
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      const message = axios.isAxiosError(err)
        ? err.response?.data?.message
        : null;
      setError(
        Array.isArray(message)
          ? message.join(", ")
          : typeof message === "string"
            ? message
            : "Unable to accept the invitation. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <motion.section
        key={registered ? "ready" : "invite"}
        {...reveal}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
      >
        <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
          PeopleOS
        </p>
        <h1 className="mt-3 text-3xl font-bold text-slate-900">
          Accept invitation
        </h1>
        {registered ? (
          <div className="mt-6 space-y-4">
            <p role="status" className="text-sm text-green-700">
              Your account is ready. Sign in to continue.
            </p>
            <motion.button
              {...press}
              type="button"
              onClick={() => onRegistered(registered)}
              className="w-full rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700"
            >
              Continue to sign in
            </motion.button>
          </div>
        ) : (
          <>
            <p className="mt-3 text-sm text-slate-600">
              Enter the invitation token provided by your administrator and
              choose a password.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <label className="block text-sm font-semibold text-slate-700">
                Invitation token
                <input
                  required
                  maxLength={128}
                  autoComplete="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal"
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Password
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal"
                />
              </label>
              <p className="text-sm text-slate-500">Use 12 or more characters, up to 72 UTF-8 bytes.</p>
              <label className="block text-sm font-semibold text-slate-700">
                Confirm password
                <input
                  type="password"
                  required
                  minLength={12}
                  maxLength={72}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3 font-normal"
                />
              </label>
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              <motion.button
                {...press}
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {loading ? "Creating account..." : "Create account"}
              </motion.button>
            </form>
            <button
              type="button"
              onClick={onBack}
              disabled={loading}
              className="mt-5 text-sm font-medium text-indigo-600 hover:underline disabled:opacity-50"
            >
              Back to sign in
            </button>
          </>
        )}
      </motion.section>
    </main>
  );
}
