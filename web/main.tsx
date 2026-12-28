import { Kbd, KbdGroup } from "./kbd";
import { changeTheme } from "./theme";
import { z } from "zod";
import { Tip, TooltipProvider } from "./tooltip";
import { PageSkeleton, WorkspaceSkeleton } from "./loading";
import { createRoot } from "react-dom/client";
import {
  useRef,
  useCallback,
  useState,
  useEffect,
  useLayoutEffect,
  lazy,
  Suspense,
} from "react";
import {
  HashRouter,
  Routes,
  Route,
  NavLink,
  useLocation,
  Navigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Notifications, notify } from "./notifications";
import {
  SquareTerminal,
  Compass,
  LayoutDashboard,
  ShieldCheck,
  FlaskConical,
  BookOpen,
  ChevronDown,
  ChevronRight,
  PanelLeft,
  X,
  Sun,
  Moon,
  Layers3,
  TableProperties,
} from "lucide-react";
import { api, type Config } from "./logic";
import { Dashboard } from "./dashboard";
import { Explorer } from "./explorer";
const Playground = lazy(() => import("./query-api"));
const Reports = () => import("./reports");
const Quality = lazy(() => Reports().then((m) => ({ default: m.Quality })));
const Checks = lazy(() => Reports().then((m) => ({ default: m.Checks })));
const Guide = lazy(() => Reports().then((m) => ({ default: m.Guide })));
import "@fontsource-variable/geist";
import "./style.css";

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});
const sidebarKey = "clarity.sidebar.v1";
const sidebarSchema = z.object({
  compact: z.boolean(),
  drawer: z.boolean(),
  collapsed: z.record(z.string(), z.boolean()),
});

function readSidebar() {
  try {
    const saved = sidebarSchema.safeParse(
      JSON.parse(localStorage.getItem(sidebarKey) ?? "null"),
    );
    if (saved.success) return saved.data;
  } catch {
    // Unavailable storage or corrupted JSON should not prevent startup.
  }
  return {
    compact: false,
    drawer: false,
    collapsed: {} as Record<string, boolean>,
  };
}

const apple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
const sidebarShortcut = apple ? "Meta+B" : "Control+B";

function App() {
  const { data: c, isError } = useQuery({
    queryKey: ["config"],
    queryFn: () => api<Config>("config"),
  });
  const [saved] = useState(readSidebar);
  const [collapsed, setCollapsed] = useState(saved.collapsed);
  const [compact, setCompact] = useState(saved.compact);
  const [drawerOpen, setDrawer] = useState(saved.drawer);
  useLayoutEffect(() => {
    try {
      localStorage.setItem(
        sidebarKey,
        JSON.stringify({ compact, collapsed, drawer: drawerOpen }),
      );
    } catch {
      // Preferences remain usable in memory when storage is blocked.
    }
  }, [compact, collapsed, drawerOpen]);
  const [mobile, setMobile] = useState(
    () => matchMedia("(max-width:800px)").matches,
  );
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const drawer = mobile && drawerOpen;
  const folded = !mobile && compact;
  const action = mobile
    ? "Open sidebar"
    : folded
      ? "Expand sidebar"
      : "Minimize sidebar";
  const dismiss = useCallback(() => {
    setDrawer(false);
    requestAnimationFrame(() => toggle.current?.focus());
  }, []);
  const toggleSidebar = useCallback(() => {
    if (!mobile) setCompact((v) => !v);
    else if (drawer) dismiss();
    else setDrawer(true);
  }, [mobile, drawer, dismiss]);
  useEffect(() => {
    if (!c) return;
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "b"
      )
        return;
      if (apple ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input,textarea,select,[role=textbox]"))
      )
        return;
      e.preventDefault();
      if (!e.repeat) toggleSidebar();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [c, toggleSidebar]);
  useEffect(() => {
    const screen = matchMedia("(max-width:800px)");
    const sync = () => {
      setMobile(screen.matches);
    };
    screen.addEventListener("change", sync);
    return () => screen.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!drawer || !c) return;
    close.current?.focus();
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [drawer, c]);
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.theme === "dark";
    } catch {
      return false;
    }
  });
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      localStorage.theme = dark ? "dark" : "light";
    } catch {
      /* In-memory theme only. */
    }
  }, [dark]);
  const previousPath = useRef(pathname);
  useEffect(() => {
    if (previousPath.current !== pathname && mobile) setDrawer(false);
    previousPath.current = pathname;
    window.scrollTo(0, 0);
  }, [pathname, mobile]);
  useEffect(() => {
    if (isError)
      notify(
        "error",
        "Connection unavailable",
        "Check the local server and refresh the page.",
      );
  }, [isError]);
  if (!c && !isError)
    return (
      <WorkspaceSkeleton
        path={pathname}
        folded={folded}
        drawer={drawer}
        collapsed={collapsed}
      />
    );
  if (!c)
    return (
      <div className="p-10">
        <Notifications dark={dark} />
        Cannot connect to Clarity. Check the local server and refresh.
      </div>
    );
  const pages = [
    {
      path: "/",
      title: "Dashboard",
      Icon: LayoutDashboard,
      group: "Workspace",
      view: <Dashboard c={c} />,
    },
    {
      path: "/explorer",
      title: "Research explorer",
      Icon: Compass,
      group: "Workspace",
      view: <Explorer c={c} />,
    },
    {
      path: "/privacy",
      title: "Privacy center",
      group: "Workspace",
      Icon: ShieldCheck,
      view: <Guide c={c} privacy />,
    },
    ...(c.operator
      ? [
          {
            path: "/quality",
            title: "Data quality",
            Icon: TableProperties,
            group: "Operations",
            view: <Quality />,
          },
          {
            path: "/lab",
            title: "Validation lab",
            group: "Operations",
            Icon: FlaskConical,
            view: <Checks />,
          },
        ]
      : []),
    {
      path: "/query-api",
      title: "Query API",
      Icon: SquareTerminal,
      group: "Resources",
      view: <Playground c={c} />,
    },
    {
      path: "/guide",
      title: "Documentation",
      Icon: BookOpen,
      group: "Resources",
      view: <Guide c={c} />,
    },
  ];
  return (
    <div
      className={"shell" + (folded ? " fold" : "") + (drawer ? " drawer" : "")}
    >
      <div className="paper-layer" aria-hidden="true" />
      <aside id="navigation" aria-label="Sidebar" inert={mobile && !drawer}>
        <div className="brand">
          <div className="logo">
            <Layers3 size={20} />
          </div>
          <span className="sidebar-text">Clarity</span>
          {mobile && (
            <button
              ref={close}
              aria-label="Close sidebar"
              aria-keyshortcuts={sidebarShortcut}
              className="ml-auto p-2"
              onClick={dismiss}
            >
              <X size={18} />
            </button>
          )}
        </div>
        <nav aria-label="Main navigation">
          {Array.from(new Set(pages.map((page) => page.group))).map((group) => {
            const open = folded || !collapsed[group];
            const panelId = "nav-" + group.toLowerCase();
            return (
              <div key={group}>
                <h4 inert={folded}>
                  <button
                    className="group-toggle"
                    aria-expanded={open}
                    aria-controls={panelId}
                    onClick={() =>
                      setCollapsed((previous) => ({
                        ...previous,
                        [group]: !previous[group],
                      }))
                    }
                  >
                    {group}
                    <ChevronDown aria-hidden="true" />
                  </button>
                </h4>
                <div
                  className="nav-panel"
                  id={panelId}
                  data-open={open}
                  inert={!open}
                >
                  <div>
                    {pages
                      .filter((page) => page.group === group)
                      .map(({ path, title, Icon }) => (
                        <Tip
                          key={path}
                          text={title}
                          disabled={!folded}
                          side="right"
                        >
                          <NavLink
                            to={path}
                            aria-label={title}
                            onClick={() => {
                              if (drawer) dismiss();
                            }}
                          >
                            <Icon />
                            <span className="sidebar-text">{title}</span>
                          </NavLink>
                        </Tip>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </nav>
      </aside>
      <div className="scrim" aria-hidden="true" onClick={dismiss} />
      <div className="workspace" inert={drawer}>
        <header>
          <Tip
            text={
              <span className="shortcut-tip">
                {action}
                <KbdGroup>
                  <Kbd>{apple ? "CMD" : "Ctrl"}</Kbd>
                  <span>+</span>
                  <Kbd>B</Kbd>
                </KbdGroup>
              </span>
            }
          >
            <button
              ref={toggle}
              aria-controls="navigation"
              aria-expanded={mobile ? drawer : !folded}
              aria-label={action}
              aria-keyshortcuts={sidebarShortcut}
              onClick={toggleSidebar}
            >
              <PanelLeft />
            </button>
          </Tip>
          <span className="crumb">
            Clarity <ChevronRight size={15} />
          </span>
          {pages.find((p) => p.path === pathname)?.title}
          <div className="grow" />
          {c.demo && <span className="tag shrink-0">Demo data</span>}
          <Tip text={dark ? "Switch to light theme" : "Switch to dark theme"}>
            <button
              aria-label="Toggle theme"
              onClick={(e) =>
                changeTheme(e.currentTarget, () =>
                  setDark((previous) => !previous),
                )
              }
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </Tip>
        </header>
        <main>
          <Suspense fallback={<PageSkeleton path={pathname} />}>
            <Routes>
              {pages.map((p) => (
                <Route key={p.path} path={p.path} element={p.view} />
              ))}
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </Suspense>
        </main>
      </div>
      <Notifications dark={dark} />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <HashRouter>
      <TooltipProvider delay={280} closeDelay={40}>
        <App />
      </TooltipProvider>
    </HashRouter>
  </QueryClientProvider>,
);
