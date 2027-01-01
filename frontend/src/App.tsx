import { LazyMotion, MotionConfig, domAnimation } from "framer-motion";
import * as motion from "framer-motion/m";
import { useMotionEffects, useMotionReduced } from "./lib/motion";
import SessionNotice from "./SessionNotice";

import CreateWorkspace from "./CreateWorkspace";
import AcceptInvitation from "./AcceptInvitation";
import { lazy, Suspense, useEffect, useState } from "react";
import axios from "axios";
import {
  Building2,
  LockKeyhole,
  Mail,
  ArrowRight,
  Loader2,
  Users,
  ShieldCheck,
} from "lucide-react";
import api, { type User, signIn, signOut, refreshSession, subscribeSession } from "./lib/api";

// Load shared layout animations with the signed-in workspace.
const preview = import.meta.env.VITE_PREVIEW_ONLY === "true";
const Preview = lazy(() => import("./Preview"));
const AccountSecurity = lazy(() => import("./AccountSecurity"));
const Workspace = lazy(() => import("./Workspace"));

export default function App() {
  const reduced = useMotionReduced();
  return (
    <MotionConfig reducedMotion="user" skipAnimations={reduced}>
      <LazyMotion features={domAnimation}>
        <Session />
      </LazyMotion>
    </MotionConfig>
  );
}

const companyId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function Session() {
  const { press, reveal } = useMotionEffects();
  const [acceptingInvitation, setAcceptingInvitation] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [tenantId, setTenantId] = useState(() => {
    const company = new URLSearchParams(location.search).get("company") ?? "";
    return companyId.test(company) ? company.toLowerCase() : "";
  });
  const [visible, setVisible] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [needsCode, setNeedsCode] = useState(false);
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(!preview);
  useEffect(() => {
    if (preview) return;
    let cancelled = false;
    sessionStorage.removeItem("peopleos_token");
    const unsubscribe = subscribeSession(setUser);
    const expired = () => setMessage("Signed out after inactivity. Please sign in again.");
    window.addEventListener("peopleos:expired",expired);
    refreshSession()
      .catch((err) => {
        if (
          !cancelled &&
          (!axios.isAxiosError(err) || err.response?.status !== 401)
        )
          setError("Unable to restore your session. Please sign in.");
      })
      .finally(() => {
        if (!cancelled) setRestoring(false);
      });
    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("peopleos:expired",expired);
    };
  }, []);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(loading) return;
    setError("");
    if (!companyId.test(tenantId.trim())) {
      setError("Enter the full company ID including hyphens. Find it in your invitation or ask your workspace owner.");
      document.getElementById("tenantId")?.focus();
      return;
    }
    setVisible(false);
    setLoading(true);

    try {
      if (recovering) {
        await api.post("/auth/recover", {
          tenantId: tenantId.trim(),
          email: email.trim(),
          password,
          code: code.trim(),
        });
        setRecovering(false);
        setNeedsCode(false);
        setPassword("");
        setCode("");
        setMessage(
          "Password changed. Sign in again with your new password.",
        );
        return;
      }
      await signIn({
        tenantId: tenantId.trim(),
        email: email.trim(),
        password,
        ...(code.trim() ? { code: code.trim() } : {}),
      });


      setCode("");
      setMessage("");
      setNeedsCode(false);

      setPassword("");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        if (err.response?.status === 403 && !recovering) setNeedsCode(true);
        if (!recovering && err.response?.status === 401) {
          setError("Sign-in failed. Check the company ID and work email, then show the password to check for extra spaces. If needed, use password recovery.");
          return;
        }
        setError(
          (Array.isArray(err.response?.data?.message)
            ? err.response?.data.message.join(" ")
            : err.response?.data?.message) ||
            "Unable to connect. Please check your details and try again.",
        );
      } else {
        setError("Something went wrong. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    try {
      await signOut();
      window.history.replaceState(null, "", window.location.pathname);
      setUser(null);
      setTenantId("");
      setEmail("");
      setPassword("");
    } catch {
      window.alert("Unable to sign out. Please try again.");
    }
  }
  if (restoring)
    return (
      <main
        role="status"
        className="min-h-screen flex items-center justify-center"
      >
        Restoring session...
      </main>
    );

  if (user?.enrollMfa) return <main className="mx-auto max-w-xl space-y-4 p-6">
    <SessionNotice />
    <h1 className="text-xl font-bold">Set up two-step sign-in</h1>
    <p>Save your recovery codes before continuing.</p>
    <Suspense fallback={<p role="status">Loading security settings…</p>}><AccountSecurity /></Suspense>
    <button className="underline" onClick={()=>void refreshSession().catch(()=>setUser(null))}>Continue to workspace</button>
    <button className="ml-4 underline" onClick={handleLogout}>Sign out</button>
  </main>;
  if (user)
    return (
      <Suspense
        fallback={
          <main className="grid min-h-screen place-items-center" role="status">
            Opening workspace…
          </main>
        }
      >
        <SessionNotice />
        <Workspace user={user} logout={handleLogout} />
      </Suspense>
    );
  if (creatingWorkspace)
    return (
      <CreateWorkspace
        onBack={() => setCreatingWorkspace(false)}
        onCreated={({ tenantId, email }) => {
          setTenantId(tenantId);
          setEmail(email);
          setError("");
          setCreatingWorkspace(false);
        }}
      />
    );
  if (acceptingInvitation) {
    return (
      <AcceptInvitation
        onBack={() => setAcceptingInvitation(false)}
        onRegistered={({ tenantId, email }) => {
          setTenantId(tenantId);
          setEmail(email);
          setError("");
          setAcceptingInvitation(false);
        }}
      />
    );
  }

  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-2">
      {/* Brand panel */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="absolute -bottom-40 -left-32 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500">
            <Building2 size={25} />
          </div>
          <span className="text-2xl font-bold tracking-tight">PeopleOS</span>
        </div>

        <motion.div {...reveal} className="relative max-w-lg">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-indigo-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Your people. One workspace.
          </div>
          <h1 className="text-5xl font-bold leading-tight tracking-tight">
            Make work
            <span className="block text-indigo-400">work better.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-slate-400">
            A unified workspace to manage your people, teams and everyday HR
            operations.
          </p>

          <div className="mt-12 grid grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <Users className="mb-3 text-indigo-400" size={23} />
              <p className="font-semibold">People management</p>
              <p className="mt-1 text-sm text-slate-400">
                Your team, organized.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-5">
              <ShieldCheck className="mb-3 text-indigo-400" size={23} />
              <p className="font-semibold">Secure workspace</p>
              <p className="mt-1 text-sm text-slate-400">
                Built around your company.
              </p>
            </div>
          </div>
        </motion.div>

        <p className="relative text-sm text-slate-400">
          © 2027 PeopleOS. All rights reserved.
        </p>
      </section>

      {/* Login panel */}
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <motion.div {...reveal} className="w-full max-w-md">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Building2 size={22} />
            </div>
            <span className="text-2xl font-bold text-slate-900">PeopleOS</span>
          </div>

          {preview ? (
            <Suspense fallback={<p role="status">Loading preview…</p>}><Preview /></Suspense>
          ) : <>
          <div className="mb-9">
            <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
              Welcome back
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              {recovering ? "Reset your password" : "Sign in to your workspace"}
            </h2>
            <p className="mt-3 text-slate-500">
              {recovering
                ? "Enter an emailed reset code or a saved recovery code. Two-step sign-in stays enabled if configured."
                : "Enter your company and account details to continue."}
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label
                htmlFor="tenantId"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Company / Tenant ID
              </label>
              <div className="relative">
                <Building2
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={19}
                />
                <input
                  id="tenantId"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={tenantId}
                  onChange={(e) => { setTenantId(e.target.value); setNeedsCode(false); setCode(""); }}
                  placeholder="Enter your company tenant ID"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Work email
              </label>
              <div className="relative">
                <Mail
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={19}
                />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setNeedsCode(false); setCode(""); }}
                  placeholder="you@company.com"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                {recovering ? "New password" : "Password"}
              </label>
              <div className="relative">
                <LockKeyhole
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={19}
                />
                <input
                  id="password"
                  type={visible ? "text" : "password"}
                  required
                  autoComplete={
                    recovering ? "new-password" : "current-password"
                  }
                  minLength={recovering ? 12 : 8}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-20 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
                <button type="button" aria-controls="password"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 px-3 min-h-11 text-sm font-semibold text-indigo-700">
                  {visible ? "Hide" : "Show"}
                </button>
              </div>
              {password.trim() !== password && (
                <p role="status" className="mt-2 text-sm text-amber-800">Your password starts or ends with a space. Check it before continuing.</p>
              )}
            </div>

            {(needsCode || recovering) && (
              <motion.label
                {...reveal}
                className="block text-sm font-semibold text-slate-700"
              >
                {recovering
                  ? "Recovery code"
                  : "Authenticator or recovery code"}
                <input
                  required
                  className="mt-2 block w-full rounded-xl border border-slate-300 px-4 py-3"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  maxLength={24}
                />
              </motion.label>
            )}
            {message && (
              <motion.p {...reveal} role="status">
                {message}
              </motion.p>
            )}
            {error && (
              <motion.div
                {...reveal}
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </motion.div>
            )}

            <motion.button
              {...press}
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={19} className="motion-safe:animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  {recovering ? "Reset password" : "Sign in to PeopleOS"}
                  <ArrowRight size={19} />
                </>
              )}
            </motion.button>
          </form>
          {recovering&&<button className="mx-auto block py-3 text-indigo-700" type="button" disabled={!tenantId||!email||loading} onClick={async()=>{
            setLoading(true);setError("");
            try{await api.post("/auth/request-reset",{tenantId:tenantId.trim(),email:email.trim()});setMessage("If the account is eligible and email is configured, check your inbox for a 15-minute code.")}
            catch{setError("Check the company ID and email, then retry later.")}finally{setLoading(false)}
          }}>Email a reset code</button>}
          <button
            className="mx-auto mt-4 block text-sm font-medium text-indigo-700"
            type="button"
            onClick={() => {
              setRecovering(!recovering);
              setNeedsCode(false);
              setPassword("");
              setError("");
              setCode("");
              setMessage("");
            }}
          >
            {recovering ? "Back to sign in" : "Reset with a recovery code"}
          </button>
          <button
            type="button"
            onClick={() => {
              setError("");
              setAcceptingInvitation(true);
            }}
            className="mx-auto mt-6 block text-sm font-medium text-indigo-600 hover:underline"
          >
            Have an invitation? Create your account
          </button>
          <button
            type="button"
            onClick={() => {
              setError("");
              setCreatingWorkspace(true);
            }}
            className="mx-auto mt-3 block text-sm font-medium text-indigo-600 hover:underline"
          >
            New company? Create a workspace
          </button>

          </>}
          <details className="mt-8 text-sm text-slate-600">
            <summary className="text-center">Preview terms and privacy</summary>
            <p className="mt-3">Use synthetic records only. Workspace operators can access stored data and backups. Workspace administrators manage employee records and can export data.</p>
            <p className="mt-2">Leave and payroll previews require human review. No payments are made. Optional external AI requires workspace and individual opt-in. Ask your operator for access, correction or deletion.</p>
          </details>
        </motion.div>
      </section>
    </main>
  );
}
