import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { LoaderCircle, Settings2 } from "lucide-react";
import { LoginForm, type LoginScreenshot } from "@/components/login-form";
import { WorkspaceApp } from "@/components/workspace-app";
import {
  WorkspaceRuntimeProvider,
  type WorkspaceRuntime,
} from "@/components/workspace-runtime";
import { useLanguage } from "@/components/language-provider";
import { demoWorkspace } from "@/lib/demo";
import { readPreference } from "@/lib/preferences";
import { desktopClient, desktopRuntime, loadWorkspace } from "./client";
import { native, type DesktopSettings } from "./native";
import { ConnectionSettings } from "./settings";
import overview from "../docs/screenshots/overview.webp?url";
import tasks from "../docs/screenshots/tasks.webp?url";
import notes from "../docs/screenshots/notes.webp?url";

const noteFiles = import.meta.glob<string>("../content/demo/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});
const desktopDemo = {
  ...demoWorkspace,
  notes: demoWorkspace.notes.map((note) => ({
    ...note,
    content: noteFiles[`../content/demo/${note.id}.md`] ?? note.content,
  })),
};
const screenshots: LoginScreenshot[] = [
  {
    id: "overview",
    label: "Overview",
    src: overview,
    width: 1600,
    height: 900,
  },
  { id: "tasks", label: "Tasks", src: tasks, width: 1600, height: 900 },
  { id: "notes", label: "Notes", src: notes, width: 1600, height: 900 },
];
type Loaded = Awaited<ReturnType<typeof loadWorkspace>>;

export function DesktopApp() {
  const { t } = useLanguage();
  const [settings, setSettings] = useState<DesktopSettings>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [demo, setDemo] = useState(false);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const guard = useRef<(() => Promise<boolean>) | null>(null);
  const closing = useRef(false);
  const client = useMemo(
    () =>
      settings?.connection ? desktopClient(settings.connection) : undefined,
    [settings?.connection],
  );
  const clearWorkspace = useCallback(() => {
    setLoaded(undefined);
    setDemo(false);
    setStartupError("");
  }, []);
  const runtime = useMemo<WorkspaceRuntime>(() => {
    const base = client
      ? desktopRuntime(client, clearWorkspace)
      : ({
          async mutate<T>(): Promise<T> {
            throw new Error("Connect your workspace first.");
          },
          async search() {
            return { results: [] };
          },
          async backdrop() {
            return null;
          },
          async signOut() {
            clearWorkspace();
          },
          leaveDemo: clearWorkspace,
          download: (content: string, filename: string) =>
            native.export(content, filename),
        } satisfies WorkspaceRuntime);
    return {
      ...base,
      desktop: true,
      registerCloseGuard(callback) {
        guard.current = callback;
        return () => {
          if (guard.current === callback) guard.current = null;
        };
      },
    };
  }, [client, clearWorkspace, catalogRevision]);

  useEffect(() => {
    const theme = readPreference("theme");
    if (theme === "light" || theme === "dark")
      document.documentElement.dataset.theme = theme;
    const updateTheme = () =>
      void invoke("set_window_theme", {
        theme: document.documentElement.dataset.theme ?? "dark",
      });
    const themeObserver = new MutationObserver(updateTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    updateTheme();
    native
      .settings()
      .then(setSettings)
      .catch((error) => setStartupError(String(error)))
      .finally(() => setLoading(false));
    const intercept = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>(
        "a[href]",
      );
      if (!link) return;
      if (/^https?:\/\//.test(link.getAttribute("href") ?? "")) {
        event.preventDefault();
        void native.open(link.href).catch(() => {});
      } else if (["/", "/login"].includes(link.getAttribute("href") ?? "")) {
        event.preventDefault();
      }
    };
    document.addEventListener("click", intercept);
    const unlisten = listen("tick-close-requested", async () => {
      if (closing.current) return;
      closing.current = true;
      try {
        if (!guard.current || (await guard.current()))
          await invoke("finish_close");
      } finally {
        closing.current = false;
      }
    });
    void unlisten.then(() => invoke("enable_close_guard"));
    return () => {
      themeObserver.disconnect();
      document.removeEventListener("click", intercept);
      void unlisten.then((unsubscribe) => unsubscribe());
    };
  }, []);

  const restore = useCallback(async () => {
    if (!client) return;
    setLoading(true);
    setStartupError("");
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (data.session) setLoaded(await loadWorkspace(client));
    } catch (error) {
      setStartupError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [client]);
  useEffect(() => {
    void restore();
    return () => {
      client?.auth.stopAutoRefresh();
    };
  }, [client, restore]);

  async function signIn(identifier: string, password: string) {
    if (!client || !settings?.connection)
      throw new Error("Connect your workspace first.");
    const connection = settings.connection;
    const email =
      connection.username &&
      identifier.toLowerCase() === connection.username.toLowerCase()
        ? connection.loginEmail
        : identifier;
    if (!email.includes("@"))
      throw new Error(
        "Enter the email you used when creating your tick account.",
      );
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error)
      throw new Error(
        error.code === "invalid_credentials"
          ? "Incorrect username or password. Try again."
          : "Could not connect. Try again.",
      );
    const data = await loadWorkspace(client);
    setLoaded(data);
    setDemo(false);
  }

  async function applySettings(value: DesktopSettings) {
    if (
      JSON.stringify(value.connection) === JSON.stringify(settings?.connection)
    ) {
      setSettings({ ...value, connection: settings?.connection ?? null });
      setCatalogRevision((revision) => revision + 1);
      setSettingsOpen(false);
      return;
    }
    if (client) {
      await client.auth.signOut({ scope: "local" });
      client.auth.stopAutoRefresh();
    }
    clearWorkspace();
    setSettings(value);
    setSettingsOpen(false);
  }
  const settingsButton = (
    <button
      className="icon-button"
      type="button"
      title={t("Connection")}
      aria-label={t("Connection")}
      onClick={async () => {
        if (!guard.current || (await guard.current())) setSettingsOpen(true);
      }}
    >
      <Settings2 size={17} />
    </button>
  );

  if (loading)
    return (
      <main className="desktop-loading" aria-label={t("Loading workspace")}>
        <LoaderCircle size={24} className="spin" />
      </main>
    );
  if (startupError)
    return (
      <main className="desktop-loading">
        <div>
          <p role="alert">{t(startupError)}</p>
          <div className="desktop-recovery">
            <button className="button" onClick={() => void restore()}>
              {t("Try again")}
            </button>
            <button
              className="button"
              onClick={() => {
                void native.session
                  .removeItem("tick-desktop-session")
                  .then(() => {
                    setStartupError("");
                    clearWorkspace();
                  });
              }}
            >
              {t("Back to sign in")}
            </button>
          </div>
        </div>
      </main>
    );
  if (!settings?.connection && !demo)
    return (
      <ConnectionSettings
        settings={
          settings ?? {
            connection: null,
            tmdbConfigured: false,
            comicVineConfigured: false,
          }
        }
        onSave={applySettings}
        onDemo={() => setDemo(true)}
      />
    );
  return (
    <WorkspaceRuntimeProvider runtime={runtime}>
      {demo ? (
        <WorkspaceApp
          initial={desktopDemo}
          email="demo"
          demo
          headerActions={settingsButton}
        />
      ) : loaded ? (
        <WorkspaceApp
          initial={loaded.initial}
          initialProfile={loaded.profile}
          email={loaded.email}
          headerActions={settingsButton}
        />
      ) : (
        <LoginForm
          configured
          showPreview
          screenshots={screenshots}
          onSignIn={signIn}
          onDemo={() => setDemo(true)}
          identifierLabel="Email or username"
          identifierPlaceholder="Your email or username"
        >
          <button
            className="desktop-connection-button"
            type="button"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 size={14} />
            {t("Connection")}
          </button>
        </LoginForm>
      )}
      {settingsOpen && (
        <ConnectionSettings
          settings={
            settings ?? {
              connection: null,
              tmdbConfigured: false,
              comicVineConfigured: false,
            }
          }
          onClose={() => setSettingsOpen(false)}
          onSave={applySettings}
        />
      )}
    </WorkspaceRuntimeProvider>
  );
}
