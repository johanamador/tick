"use client";

import type { Ref } from "react";
import { Search, X } from "lucide-react";
import { useLanguage } from "./language-provider";

export function FilterSearch({
  inputRef,
  label,
  placeholder,
  value,
  onChange,
}: {
  inputRef?: Ref<HTMLInputElement>;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="search-field filter-search">
      <Search size={16} aria-hidden="true" />
      <input
        ref={inputRef}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <button
          type="button"
          className="icon-button"
          aria-label={t("Clear search")}
          onClick={() => onChange("")}
        >
          <X size={13} />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </div>
  );
}
