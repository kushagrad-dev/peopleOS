import { motion } from "framer-motion";
import { transition, useMotionEffects } from "./lib/motion";
import { PageBoundary } from "./PageBoundary";
import { lazy, Suspense, useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  Users,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  BookOpen,
  Wallet,
  Settings,
  LogOut,
  Mail,
  UserPlus,
  ArrowUpRight,
  ArrowRight,
  Bell,
  RefreshCw,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { Insights, Tools, type Person } from "./Insights";
import api from "./lib/api";
import { DirectoryTransfer, PersonalTransfer } from "./Transfer";
import { LeaveBalances, LeaveSettings, LeaveNotifications } from "./LeaveWorkflow";
const Audit = lazy(() => import("./AuditLog"));
const Billing = lazy(() => import("./Billing"));
const People = lazy(() => import("./EmployeeDirectory"));
const Invite = lazy(() => import("./InviteUser"));
const Leave = lazy(() => import("./MyLeaveRequests"));
const Review = lazy(() => import("./TeamLeaveRequests"));
const Time = lazy(() => import("./Time"));
const Assistant = lazy(() => import("./HrAssistant"));
const Payroll = lazy(() => import("./Payroll"));
const Security = lazy(() => import("./AccountSecurity"));

type User = { fullName: string; email: string; tenantId: string; role: string };
type Overview = {
  workspace: string;
  directory: Person[];
  leaveCounts: { status: string; _count: number }[];
  employees: number | null;
  departments: number | null;
  requests: number;
  pending: number;
  unread: number;
  notifications: {
    id: string;
    title: string;
    createdAt: string;
    readAt: string | null;
    type: string;
  }[];
};
const nav = [
  ["overview", "Overview", LayoutDashboard],
  ["people", "People", Users],
  ["invite", "Invitations", UserPlus],
  ["leave", "My leave", CalendarDays],
  ["team-leave", "Leave reviews", ClipboardCheck],
  ["time", "Time & attendance", Clock3],
  ["assistant", "Policy assistant", BookOpen],
  ["payroll", "Payroll", Wallet],
  ["settings", "Settings", Settings],
] as const;
const roleName = (role: string) => role.toLowerCase().replaceAll("_", " ");
function current() {
  return location.hash.slice(1) || "overview";
}
export default function Workspace({
  user,
  logout,
}: {
  user: User;
  logout: () => void;
}) {
  const { press, reveal, reduced } = useMotionEffects();
  const hr = ["OWNER", "ADMIN", "HR_MANAGER"].includes(user.role);
  const reviewer = hr || user.role === "MANAGER";
  const [directoryVersion, refreshDirectory] = useState(0);
  const [dark, setDark] = useState(() => localStorage.getItem("peopleos-theme")==="dark");
  const [route, go] = useState(current);
  const [data, setData] = useState<Overview>();

  const [error, setError] = useState("");
  const [version, reload] = useState(0);
  const [loading, wait] = useState(true);
  const refresh = () => reload((n) => n + 1);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    function reconnect() {
      reload((v) => v + 1);
    }
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, []);
  const links = nav.filter(([key]) => {
    if (key === "people" || key === "invite") return hr;
    if (key === "team-leave") return reviewer;

    return true;
  });
  const [page, label] = links.find(([key]) => key === route.split("/")[0]) ?? links[0];
  const payroll = ["OWNER", "ADMIN"].includes(user.role);
  const leavePage = reviewer ? "team-leave" : "leave";
  useEffect(() => {
    function change() {
      go(current());
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    let active = true;
    async function load() {
      wait(true);
      try {
        const overview = await api.get<Overview>("/overview");
        if (active) {
          setData(overview.data);
          setError("");
        }
      } catch {
        if (active)
          setError("Workspace details are unavailable. Refresh to try again.");
      } finally {
        if (active) wait(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [version, route]);
  const stats = [
    ...(hr
      ? [
          {
            label: "Employees",
            value: data?.employees,
            icon: Users,
            to: "people",
          },
          {
            label: "Departments",
            value: data?.departments,
            icon: Building2,
            to: "people",
          },
        ]
      : []),
    {
      label: reviewer ? "Pending reviews" : "Pending requests",
      value: data?.pending,
      icon: ClipboardCheck,
      to: leavePage,
    },
    {
      label: reviewer ? "Team requests" : "My requests",
      value: data?.requests,
      icon: CalendarDays,
      to: leavePage,
    },
    ...(!hr
      ? [
          {
            label: "Unread notices",
            value: data?.unread,
            icon: Mail,
            to: "leave",
          },
        ]
      : []),
  ];
  const quick = links
    .filter(([key]) =>
      (hr
        ? ["invite", "team-leave", "time"]
        : ["leave", "time", "assistant", "settings"]
      ).includes(key),
    )
    .slice(0, 3);
  return (
    <div data-theme={dark ? "dark" : "light"} className="workspace min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-white focus:p-3"
        href="#content"
        onClick={(e) => {
          e.preventDefault();
          heading.current?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="side flex flex-col lg:sticky lg:top-0 lg:h-screen lg:overflow-auto">
        <div className="flex items-center justify-between px-5 py-4 lg:pt-7 lg:pb-9">
          <a
            href="#overview"
            className="flex items-center gap-3 text-xl text-white font-bold tracking-tight"
          >
            <img width="34" height="34" alt="" src="/favicon.svg" />
            PeopleOS
          </a>
          <button className="text-slate-200 text-sm lg:hidden" onClick={logout}>
            Sign out
          </button>
        </div>
        <p className="hidden lg:block px-6 text-[11px] tracking-widest font-semibold text-slate-400 mb-3 uppercase">
          Workspace
        </p>
        <motion.nav
          layoutScroll
          aria-label="Workspace sections"
          className="isolate flex gap-1 px-3 pb-3 overflow-x-auto lg:overflow-visible lg:flex-col"
        >
          {links.map(([key, title, Icon]) => (
            <a
              key={key}
              href={"#" + key}
              aria-current={page === key ? "page" : undefined}
              className="menu-link relative flex items-center gap-3 whitespace-nowrap text-sm rounded-lg px-3 py-3 font-medium"
            >
              {page === key && (
                <motion.span
                  aria-hidden
                  layoutId={reduced ? undefined : "active-section"}
                  className="menu-highlight"
                  transition={{ type: "spring", stiffness: 530, damping: 42 }}
                />
              )}
              <Icon size={18} aria-hidden />
              {key === "payroll" && !payroll ? "My payslips" : title}
              {key === "team-leave" && !!data?.pending && (
                <span className="ml-auto rounded-full bg-indigo-500 px-2 text-xs text-white">
                  {data.pending}
                </span>
              )}
            </a>
          ))}
        </motion.nav>
        <div className="hidden lg:block mt-auto p-4">
          <div className="border-t border-white/15 pt-4">
            <button
              className="menu-link flex items-center gap-3 w-full text-sm rounded-lg px-3 py-3 font-medium"
              onClick={logout}
            >
              <LogOut size={18} />
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between px-5 sm:px-9 h-18 gap-3 border-b border-slate-200 bg-white">
          <div className="flex items-center gap-2 min-w-0 text-sm text-slate-600">
            <Building2 size={18} className="shrink-0" />
            <span className="truncate font-medium">
              {data?.workspace ?? "Workspace"}
            </span>
            <ChevronRight
              className="hidden sm:block shrink-0 text-slate-400"
              size={14}
            />
            <span className="hidden sm:block shrink-0">{label}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <Tools dark={dark} toggle={() => {
              localStorage.setItem("peopleos-theme", dark ? "light" : "dark");
              setDark(!dark);
            }} pages={links.map(([key,title])=>({key,title}))} people={data?.directory ?? []} />
            <a
              href="#leave"
              aria-label={"Notifications, " + (data?.unread ?? 0) + " unread"}
              className="relative p-1 text-slate-600"
            >
              <Bell size={20} />
              {!!data?.unread && (
                <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-indigo-600 ring-2 ring-white" />
              )}
            </a>
            <a
              href="#settings"
              title="Account settings"
              className="flex items-center gap-3"
            >
              <span className="sr-only">Account settings</span>
              <span className="bg-indigo-100 text-indigo-800 font-semibold text-sm w-9 h-9 rounded-full grid place-items-center">
                {user.fullName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <span className="hidden sm:block">
                <strong className="block text-sm max-w-48 truncate">
                  {user.fullName}
                </strong>
                <span className="block capitalize text-xs text-slate-600">
                  {roleName(user.role)}
                </span>
              </span>
            </a>
          </div>
        </header>
        <main
          id="content"
          className="px-4 py-6 sm:px-9 sm:py-9 max-w-7xl mx-auto space-y-6"
        >
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-2xl sm:text-3xl font-bold tracking-tight focus:outline-none"
              >
                {page === "overview"
                  ? "Welcome, " + user.fullName
                  : page === "payroll" && !payroll
                    ? "My payslips"
                    : label}
              </h1>
              {page === "overview" && (
                <p className="mt-1 text-sm text-slate-600">
                  {new Intl.DateTimeFormat("en", {
                    dateStyle: "full",
                  }).format()}
                </p>
              )}
            </div>
            {page === "overview" && (
              <motion.button
                {...press}
                disabled={loading}
                aria-label="Refresh overview"
                className="bg-white text-slate-600 border border-slate-200 rounded-lg p-2.5"
                onClick={refresh}
              >
                <RefreshCw
                  size={17}
                  className={loading ? "motion-safe:animate-spin" : ""}
                />
              </motion.button>
            )}
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 text-red-800 p-3 text-sm"
            >
              {error}{" "}
              <button className="underline" onClick={refresh}>
                Retry
              </button>
            </p>
          )}
          <PageBoundary key={page}>
            <Suspense fallback={<div role="status" className="panel space-y-4 motion-safe:animate-pulse">
              <span className="sr-only">Loading page…</span>
              <div aria-hidden="true" className="h-6 w-2/5 rounded bg-slate-200" />
              <div aria-hidden="true" className="h-24 rounded bg-slate-100" />
              <div aria-hidden="true" className="h-12 rounded bg-slate-100" />
            </div>}>
              <motion.div
                {...reveal}
                initial={page === "overview" ? false : reveal.initial}
                className="space-y-6"
              >
                {page === "overview" && (
                  <>
                    <div
                      className={
                        "grid gap-3 sm:gap-4 grid-cols-2 " +
                        (hr ? "xl:grid-cols-4" : "md:grid-cols-3")
                      }
                    >
                      {stats.map(({ label, value, icon: Icon, to }, index) => (
                        <motion.a
                          initial={reduced ? false : { y: 6 }}
                          animate={{
                            y: 0,
                            transition: { ...transition, delay: index * 0.035 },
                          }}
                          whileHover={reduced ? undefined : { y: -3 }}
                          whileTap={reduced ? undefined : { scale: 0.985 }}
                          transition={{ duration: 0.14 }}
                          className="panel metric"
                          key={label}
                          href={"#" + to}
                        >
                          <div className="flex items-center justify-between mb-5">
                            <span className="rounded-xl p-2.5">
                              <Icon size={19} />
                            </span>
                            <ArrowUpRight
                              size={17}
                              className="text-slate-400"
                            />
                          </div>
                          <p className="text-3xl font-semibold tracking-tight">
                            {value ?? "–"}
                          </p>
                          <p className="text-sm text-slate-600 mt-1">{label}</p>
                        </motion.a>
                      ))}
                    </div>
                    {user.role==="OWNER" && data?.employees===0 && <section className="panel space-y-3">
                      <h2 className="text-lg font-semibold">Set up your workspace</h2>
                      <p className="text-sm text-slate-600">Start with your own employee profile to use attendance and leave. Then add a department and invite your team.</p>
                      <div className="flex flex-wrap gap-4 text-sm font-medium text-indigo-700">
                        <a href="#settings" className="underline">Link your profile</a>
                        <a href="#people" className="underline">Add departments</a>
                        <a href="#invite" className="underline">Invite teammates</a>
                      </div>
                    </section>}
                    {data ? <Insights people={data.directory} counts={data.leaveCounts} hr={hr} /> : loading && <div role="status" className="panel motion-safe:animate-pulse h-48">Loading insights…</div>}
                    <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
                      <section className="panel">
                        <div className="flex justify-between gap-2">
                          <h2 className="font-semibold text-lg">
                            Notifications
                          </h2>
                          <a
                            className="text-indigo-700 font-medium text-sm"
                            href="#leave"
                          >
                            Open inbox
                          </a>
                        </div>
                        {data && !data.notifications.length && (
                          <div className="py-10 text-center">
                            <div className="inline-flex bg-slate-100 rounded-full p-3 text-slate-600 mb-3">
                              <Bell size={21} />
                            </div>
                            <p className="font-medium">You’re all caught up</p>
                            <p className="text-sm mt-1 text-slate-600">
                              Leave updates will appear here.
                            </p>
                          </div>
                        )}
                        {data?.notifications.map((n) => (
                          <a
                            key={n.id}
                            className="flex gap-3 items-center py-4 border-b border-slate-100 text-sm"
                            href={
                              n.type === "SUBMITTED" && reviewer
                                ? "#team-leave"
                                : "#leave"
                            }
                          >
                            <span
                              className={
                                "size-2 shrink-0 rounded-full " +
                                (n.readAt ? "bg-slate-200" : "bg-indigo-600")
                              }
                            />
                            <span className="grow">{n.title}</span>
                            <span className="text-xs text-slate-600">
                              {new Date(n.createdAt).toLocaleDateString()}
                            </span>
                          </a>
                        ))}
                      </section>
                      <section className="panel">
                        <h2 className="font-semibold text-lg mb-3">
                          Quick actions
                        </h2>
                        {quick.map(([key, title, Icon]) => (
                          <motion.a
                            {...press}
                            key={key}
                            href={"#" + key}
                            className="flex gap-3 items-center group rounded-lg hover:bg-slate-50 py-4 border-b border-slate-100 last:border-0 text-sm font-medium"
                          >
                            <Icon className="text-indigo-600" size={18} />
                            {key === "invite"
                              ? "Invite a teammate"
                              : key === "team-leave"
                                ? "Review leave"
                                : key === "settings"
                                  ? "Manage account"
                                  : title}
                            <ArrowRight
                              size={16}
                              className="ml-auto text-slate-400 group-hover:text-indigo-600"
                            />
                          </motion.a>
                        ))}
                      </section>
                    </div>
                  </>
                )}
                {page === "people" && hr && (
                  <>
                    <DirectoryTransfer
                      owner={user.role === "OWNER"}
                      onImport={() => {
                        refreshDirectory((n) => n + 1);
                        refresh();
                      }}
                    />
                    <People selected={route.split("/")[1]} key={directoryVersion} onChanged={refresh} />
                  </>
                )}
                {page === "invite" && hr && <Invite role={user.role} />}
                {page === "leave" && <>
                  <LeaveBalances version={version} />
                  <Leave onChanged={refresh} />
                  <LeaveNotifications version={version} />
                </>}
                {page === "team-leave" && reviewer && (
                  <>
                    {hr && <LeaveSettings version={version} onChanged={refresh} />}
                    <Review onChanged={refresh} />
                  </>
                )}
                {page === "time" && <Time team={reviewer} edit={hr} />}
                {page === "assistant" && <Assistant role={user.role} onSubmitted={refresh} />}
                {page === "payroll" && (
                  <Payroll key={String(payroll)} canManage={payroll} version={version} onChanged={refresh} />
                )}
                {page === "settings" && (
                  <>
                    <div className="panel space-y-2 text-sm">
                      <h2 className="flex items-center gap-2 text-lg font-semibold">
                        <ShieldCheck size={20} className="text-indigo-600" />
                        My account
                      </h2>
                      <p>{user.email}</p>
                      <p className="text-slate-600">
                        Company ID ·{" "}
                        <code className="select-all">{user.tenantId}</code>
                      </p>
                    </div>
                    <PersonalTransfer
                      owner={user.role === "OWNER"}
                      onLink={refresh}
                    />
                    <Security />
                    {payroll && <>
                      <Billing version={version} onChanged={refresh} canChange={user.role === "OWNER"} />
                      <Audit version={version} />
                    </>}
                  </>
                )}
              </motion.div>
            </Suspense>
          </PageBoundary>
        </main>
      </div>
    </div>
  );
}
