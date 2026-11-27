import React, { Component, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { LanguageProvider } from "@/components/language-provider";
import { DesktopApp } from "./app";
import "../app/globals.css";
import "./style.css";
import "../components/wishlist.css";

class DesktopErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <main className="desktop-loading">
          <div>
            <p>tick could not open this view.</p>
            <button className="button" onClick={() => window.location.reload()}>
              Reload
            </button>
            <button
              className="button"
              onClick={() => void invoke("finish_close")}
            >
              Close
            </button>
          </div>
        </main>
      );
    return this.props.children;
  }
}

createRoot(document.getElementById("root")!).render(
  <DesktopErrorBoundary>
    <LanguageProvider>
      <DesktopApp />
    </LanguageProvider>
  </DesktopErrorBoundary>,
);
