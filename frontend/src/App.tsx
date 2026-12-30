import {Welcome,WorkspaceTools} from "./Welcome";
import Desk from "./Desk";
import Personnel from "./Personnel";
import Operations from "./Operations";
import Attendance from "./Attendance";
import InviteUser from "./InviteUser";
import CreateWorkspace from "./CreateWorkspace";
import AcceptInvitation from "./AcceptInvitation";
import MyLeaveRequests from "./MyLeaveRequests";
import TeamLeaveRequests from "./TeamLeaveRequests";
import EmployeeDirectory from "./EmployeeDirectory";
import AuditLog from "./AuditLog";
import HrAssistant from "./HrAssistant";
import Payroll from "./Payroll";
import Billing from "./Billing";
import { LeaveBalances, LeaveSettings, LeaveNotifications } from "./LeaveWorkflow";
import { useEffect, useState } from "react";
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
import api, { refreshSession, signIn, signOut, subscribeSession } from "./lib/api";
import type { User } from "./lib/api";

type DashboardStats = {
  employees: number;
  departments: number;
  pendingLeaves: number;
  totalLeaves: number;
  systemStatus: string;
};

const initialStats: DashboardStats = {
  employees: 0,
  departments: 0,
  pendingLeaves: 0,
  totalLeaves: 0,
  systemStatus: "Checking...",
};

function App() {
  const [acceptingInvitation, setAcceptingInvitation] = useState(false);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [tenantId, setTenantId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [logoutError, setLogoutError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [stats, setStats] = useState(initialStats);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState("");
  const [importVersion, setImportVersion] = useState(0);
  const [overviewVersion, setOverviewVersion] = useState(0);
  const [assistantLeaveVersion, setAssistantLeaveVersion] = useState(0);
  useEffect(() => {
    // Remove the legacy browser-stored token; new access tokens stay in memory.
    sessionStorage.removeItem("peopleos_token");
    const unsubscribe = subscribeSession(setUser);
    let active = true;
    void refreshSession().catch(() => undefined).finally(() => {
      if (active) setRestoring(false);
    });
    return () => { active = false; unsubscribe(); };
  }, []);
  const isHR = !!user && ["OWNER", "ADMIN", "HR_MANAGER"].includes(user.role);
  const canReview = isHR || user?.role === "MANAGER";
  const canAudit = !!user && ["OWNER", "ADMIN"].includes(user.role);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const loadOverview = async () => {
      setDashboardLoading(true);
      setDashboardError("");
      try {
        const [health, leave, employees, departments] = await Promise.all([
          api.get<{ status: string }>("/health"),
          api.get<{ totalRequests: number; leaves: { status: string }[] }>(
            canReview ? "/leaves" : "/leaves/my",
          ),
          isHR
            ? api.get<{ totalEmployees: number }>("/employees")
            : Promise.resolve(null),
          isHR
            ? api.get<{ totalDepartments: number }>("/departments")
            : Promise.resolve(null),
        ]);
        if (!cancelled)
          setStats({
            employees: employees?.data.totalEmployees ?? 0,
            departments: departments?.data.totalDepartments ?? 0,
            pendingLeaves: leave.data.leaves.filter(
              (item) => item.status === "PENDING",
            ).length,
            totalLeaves: leave.data.totalRequests,
            systemStatus:
              health.data.status === "ok" ? "Online" : "Unavailable",
          });
      } catch {
        if (!cancelled)
          setDashboardError("Unable to load the overview. Please try again.");
      } finally {
        if (!cancelled) setDashboardLoading(false);
      }
    };
    void loadOverview();
    return () => {
      cancelled = true;
    };
  }, [user, isHR, canReview, overviewVersion]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await signIn({
        tenantId: tenantId.trim(),
        email: email.trim(),
        password,
      });

      setPassword("");
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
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
    setLogoutError("");
    setLoggingOut(true);
    try {
      await signOut();
      setTenantId("");
      setEmail("");
      setPassword("");
      setStats(initialStats);
    } catch {
      setLogoutError("Unable to sign out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  }

  if (restoring) {
    return <main className="min-h-screen grid place-items-center bg-slate-50 text-slate-600" role="status">Restoring session...</main>;
  }

  if (user) {
    return (
      <main key={user.tenantId + ":" + user.id} className="min-h-screen bg-slate-50 px-3 py-5 sm:px-6">
        <section className="mx-auto w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-8">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Building2 size={25} />
          </div>
          <p className="text-sm font-medium text-indigo-600">
            PEOPLEOS WORKSPACE
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            Welcome, {user.fullName}
          </h1>
          <p className="mt-2 text-slate-500">
            Manage your people and leave in one place.
          </p>
          <nav
            aria-label="Workspace sections"
            className="mt-6 flex flex-wrap gap-2"
          >
            <a
              href="#overview"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Overview
            </a>
            {isHR && (
              <a
                href="#people"
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                People
              </a>
            )}
            <a href="#personnel" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700">Records</a>
            <a href="#attendance" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Attendance</a>
            <a
              href="#leave"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Leave
            </a>
            <a href="#notifications" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Notifications</a>
            {canAudit && <a href="#billing" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Subscription</a>}
            {canAudit && <a href="#audit" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Audit history</a>}
            <a href="#payroll" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">{canAudit ? "Payroll" : "Payslips"}</a>
            <a href="#assistant" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">HR assistant</a>
          </nav>

          <WorkspaceTools owner={user.role==="OWNER"} changed={()=>setOverviewVersion(v=>v+1)} />
          <div id="overview" className="mt-8" aria-live="polite">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Overview</h2>
              <button
                type="button"
                onClick={() => setOverviewVersion((version) => version + 1)}
                disabled={dashboardLoading}
                className="text-sm font-medium text-indigo-600 disabled:opacity-50"
              >
                Refresh
              </button>
            </div>
            {dashboardLoading ? (
              <p className="mt-4 text-sm text-slate-500">Loading overview...</p>
            ) : dashboardError ? (
              <p role="alert" className="mt-4 text-sm text-red-700">
                {dashboardError}
              </p>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  ...(isHR
                    ? [
                        { label: "Employees", value: stats.employees },
                        { label: "Departments", value: stats.departments },
                      ]
                    : []),
                  {
                    label: canReview ? "Pending requests" : "My pending requests",
                    value: stats.pendingLeaves,
                  },
                  {
                    label: canReview ? "Leave requests" : "My leave requests",
                    value: stats.totalLeaves,
                  },
                  { label: "API status", value: stats.systemStatus },
                ].map(({ label, value }) => (
                  <div
                    key={label}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <p className="text-sm text-slate-500">{label}</p>
                    <p className="mt-1 text-xl font-semibold text-slate-900">
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
          {isHR && (
            <div id="people">
              <EmployeeDirectory key={importVersion}
                onChanged={() => setOverviewVersion((version) => version + 1)}
              />
              <InviteUser role={user.role} />
            </div>
          )}
          <Attendance />
          <Desk version={overviewVersion} />
          <Personnel hr={isHR} version={overviewVersion} />
          <Operations hr={isHR} review={canReview} version={overviewVersion} changed={() => { setImportVersion(v => v+1); setOverviewVersion(v => v+1); }} />
          <div id="leave" className="mt-8 space-y-4">
            <LeaveBalances version={overviewVersion} />
            {isHR && <LeaveSettings version={overviewVersion} onChanged={() => setOverviewVersion(v => v + 1)} />}
            <MyLeaveRequests key={assistantLeaveVersion}
              onChanged={() => setOverviewVersion((version) => version + 1)}
            />
            {canReview && (
              <TeamLeaveRequests
                key={overviewVersion}
                onChanged={() => setOverviewVersion((version) => version + 1)}
              />
            )}
            <LeaveNotifications version={overviewVersion} />
          </div>

          <Payroll canManage={canAudit} version={overviewVersion} onChanged={() => setOverviewVersion(v => v + 1)} />
          <HrAssistant role={user.role} onSubmitted={() => { setAssistantLeaveVersion(v => v + 1); setOverviewVersion(v => v + 1); }} />
          {canAudit && <Billing canChange={user.role === "OWNER"} version={overviewVersion} onChanged={() => setOverviewVersion(v => v + 1)} />}
          {canAudit && <AuditLog version={overviewVersion} />}
          <div className="mt-8 space-y-4 rounded-xl bg-slate-50 p-5">
            <div className="flex items-center gap-3 text-slate-700">
              <Mail size={18} className="text-slate-400" />
              <span>{user.email}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <ShieldCheck size={18} className="text-slate-400" />
              <span>Role: {user.role}</span>
            </div>
            <div className="flex items-center gap-3 text-slate-700">
              <Users size={18} className="text-slate-400" />
              <span>Status: {user.status}</span>
            </div>
          </div>

          <button
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="mt-7 w-full rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Sign out
          </button>
          {logoutError && <p role="alert" className="mt-2 text-sm text-red-700">{logoutError}</p>}
        </section>
      </main>
    );
  }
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

        <div className="relative max-w-lg">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-indigo-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Your people. One workspace.
          </div>
          <h1 className="text-5xl font-bold leading-tight tracking-tight">
            Make work
            <span className="block text-indigo-400">work better.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-8 text-slate-400">
            Track time, approve leave and expenses, and keep employee records together. Built for small teams.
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
        </div>

        <p className="relative text-sm text-slate-500">
          © 2026 PeopleOS. All rights reserved.
        </p>
      </section>

      {/* Login panel */}
      <section className="flex items-center justify-center px-6 py-12 sm:px-12">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Building2 size={22} />
            </div>
            <span className="text-2xl font-bold text-slate-900">PeopleOS</span>
          </div>

          <div className="mb-9">
            <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">
              Welcome back
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
              Sign in to your workspace
            </h2>
            <p className="mt-3 text-slate-500">
              Enter your company and account details to continue.
            </p>
          </div>

          <Welcome tenantId={tenantId} email={email} start={()=>setCreatingWorkspace(true)} />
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
                  required
                  value={tenantId}
                  onChange={(e) => setTenantId(e.target.value)}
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
                  onChange={(e) => setEmail(e.target.value)}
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
                Password
              </label>
              <div className="relative">
                <LockKeyhole
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={19}
                />
                <input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-200 bg-white py-3.5 pl-12 pr-4 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3.5 font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 size={19} className="animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  Sign in to PeopleOS
                  <ArrowRight size={19} />
                </>
              )}
            </button>
          </form>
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

          <p className="mt-8 text-center text-sm text-slate-400">
            Secure access to your company workspace.
          </p>
        </div>
      </section>
    </main>
  );
}

export default App;
