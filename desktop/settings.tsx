import { useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/modal";
import { TickLogo } from "@/components/tick-logo";
import { LanguageSwitch } from "@/components/language-switch";
import { useLanguage } from "@/components/language-provider";
import { native, type DesktopSettings } from "./native";

export function ConnectionSettings({
  settings,
  onSave,
  onClose,
  onDemo,
}: {
  settings: DesktopSettings;
  onSave(settings: DesktopSettings): void | Promise<void>;
  onClose?: () => void;
  onDemo?: () => void;
}) {
  const { t } = useLanguage();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeTmdb, setRemoveTmdb] = useState(false);
  const [removeComic, setRemoveComic] = useState(false);
  const connection = settings.connection;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await native.configure(
        {
          url: String(form.get("url") ?? "").trim(),
          publishableKey: String(form.get("key") ?? "").trim(),
          username: connection?.username ?? "",
          loginEmail: connection?.loginEmail ?? "",
        },
        removeTmdb ? "" : String(form.get("tmdb") ?? "").trim() || null,
        removeComic ? "" : String(form.get("comic") ?? "").trim() || null,
      );
      await onSave(result);
    } catch (error) {
      setError(t(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }
  const form = (
    <form className="desktop-settings" onSubmit={submit}>
      <label htmlFor="connection-url">{t("Supabase URL")}</label>
      <input
        id="connection-url"
        name="url"
        type="url"
        defaultValue={connection?.url}
        placeholder="https://your-project.supabase.co"
        required
        disabled={busy}
        spellCheck={false}
      />
      <label htmlFor="connection-key">{t("Publishable key")}</label>
      <input
        id="connection-key"
        name="key"
        type="password"
        defaultValue={connection?.publishableKey}
        placeholder="sb_publishable_…"
        required
        disabled={busy}
        autoComplete="off"
      />
      <p className="desktop-field-hint">
        {t(
          "Use the public key from your Supabase project. Never enter a secret or service role key.",
        )}
      </p>
      <details>
        <summary>{t("Catalogs")}</summary>
        <label htmlFor="connection-tmdb">{t("TMDB read access token")}</label>
        <input
          id="connection-tmdb"
          name="tmdb"
          type="password"
          placeholder={
            settings.tmdbConfigured
              ? t("Saved — leave blank to keep")
              : t("Optional")
          }
          disabled={busy || removeTmdb}
          autoComplete="off"
        />
        {settings.tmdbConfigured && (
          <button
            className="desktop-text-button"
            type="button"
            onClick={() => setRemoveTmdb(!removeTmdb)}
          >
            {t(removeTmdb ? "Keep saved token" : "Remove saved token")}
          </button>
        )}
        <label htmlFor="connection-comic">{t("Comic Vine API key")}</label>
        <input
          id="connection-comic"
          name="comic"
          type="password"
          placeholder={
            settings.comicVineConfigured
              ? t("Saved — leave blank to keep")
              : t("Optional")
          }
          disabled={busy || removeComic}
          autoComplete="off"
        />
        {settings.comicVineConfigured && (
          <button
            className="desktop-text-button"
            type="button"
            onClick={() => setRemoveComic(!removeComic)}
          >
            {t(removeComic ? "Keep saved token" : "Remove saved token")}
          </button>
        )}
      </details>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        {onClose && (
          <button
            className="button"
            type="button"
            onClick={onClose}
            disabled={busy}
          >
            {t("Cancel")}
          </button>
        )}
        <button className="button primary" disabled={busy}>
          {busy ? (
            <LoaderCircle size={16} className="spin" />
          ) : (
            <ArrowRight size={16} />
          )}
          {t("Save connection")}
        </button>
      </div>
    </form>
  );
  if (onClose)
    return (
      <Modal title={t("Connection")} onClose={busy ? () => {} : onClose}>
        {form}
      </Modal>
    );
  return (
    <main className="desktop-setup">
      <header>
        <TickLogo />
        <LanguageSwitch />
      </header>
      <section>
        <h1>{t("Connect your workspace.")}</h1>
        <p>{t("Use the same Supabase project as your web installation.")}</p>
        {form}
        {onDemo && (
          <button
            type="button"
            className="desktop-text-button"
            onClick={onDemo}
          >
            {t("Open demo")}
          </button>
        )}
      </section>
    </main>
  );
}
