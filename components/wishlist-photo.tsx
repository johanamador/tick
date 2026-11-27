"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, LoaderCircle } from "lucide-react";
import { useLanguage } from "./language-provider";
import { shoppingUrl, wishImageInput, wishLogoInput } from "@/lib/wishlist";

const formats = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
];

async function squarePhoto(source: File | string, logo: boolean) {
  if (
    typeof source !== "string" &&
    (!formats.includes(source.type) || source.size > 15 * 1024 * 1024)
  )
    throw new Error("Unsupported image.");
  const objectUrl = typeof source !== "string";
  const url = objectUrl ? URL.createObjectURL(source) : source;
  const image = new Image();
  if (!objectUrl) image.crossOrigin = "anonymous";
  image.src = url;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      image.decode(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Image unavailable.")), 8000);
      }),
    ]);
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!side || !context) throw new Error("Invalid image.");
    const schema = logo ? wishLogoInput : wishImageInput;
    const dimensions = logo
      ? [
          [160, 0.88],
          [128, 0.7],
          [96, 0.6],
        ]
      : [
          [720, 0.82],
          [640, 0.72],
          [480, 0.65],
          [320, 0.55],
        ];
    for (const [size, quality] of dimensions) {
      const width = logo ? side : image.naturalWidth;
      const height = logo ? side : image.naturalHeight;
      const scale = Math.min(1, size / Math.max(width, height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(
        image,
        (image.naturalWidth - width) / 2,
        (image.naturalHeight - height) / 2,
        width,
        height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const result = schema.safeParse(canvas.toDataURL("image/webp", quality));
      if (result.success) return result.data;
    }
    throw new Error("Could not compress the image.");
  } finally {
    clearTimeout(timer);
    if (objectUrl) URL.revokeObjectURL(url);
  }
}

export function WishlistPhoto({
  image,
  logo = false,
  removeLabel,
  disabled,
  onChange,
  onReading,
}: {
  image?: string | null;
  logo?: boolean;
  removeLabel?: string | null;
  disabled: boolean;
  onChange: (image: string | null) => void;
  onReading: (reading: boolean) => void;
}) {
  const { t } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const inProgress = useRef(false);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");

  const read = useCallback(
    async (source: File | string) => {
      if (disabled || inProgress.current) return;
      inProgress.current = true;
      setReading(true);
      onReading(true);
      setError("");
      try {
        onChange(await squarePhoto(source, logo));
      } catch {
        setError(
          typeof source === "string"
            ? "Could not load this image. Copy the image or drop a downloaded file."
            : "Choose a JPG, PNG, WebP, AVIF or GIF image up to 15 MB.",
        );
      } finally {
        inProgress.current = false;
        setReading(false);
        onReading(false);
      }
    },
    [disabled, logo, onChange, onReading],
  );

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const dialog = root.current?.closest("dialog");
      const open = document.querySelectorAll("dialog[open]");
      if (!dialog?.open || open[open.length - 1] !== dialog) return;
      const clipboard = event.clipboardData;
      const file =
        Array.from(clipboard?.files ?? []).find((item) =>
          item.type.startsWith("image/"),
        ) ??
        Array.from(clipboard?.items ?? [])
          .find((item) => item.type.startsWith("image/"))
          ?.getAsFile();
      if (!file) return;
      event.preventDefault();
      void read(file);
    }
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [read]);

  return (
    <div ref={root} className="wish-photo-editor">
      <span className="field-label">{t(logo ? "Site icon" : "Photo")}</span>
      <div
        className={`wish-photo-drop ${dragging ? "dragging" : ""}`}
        onDragOver={(event) => {
          const types = event.dataTransfer.types;
          if (
            disabled ||
            reading ||
            !(types.includes("Files") || types.includes("text/uri-list"))
          )
            return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (disabled || reading) return;
          const files = Array.from(event.dataTransfer.files);
          const file =
            files.find((candidate) => candidate.type.startsWith("image/")) ??
            files[0];
          const url = event.dataTransfer
            .getData("text/uri-list")
            .split(/\r?\n/)
            .find((line) => line && !line.startsWith("#"));
          if (file) void read(file);
          else if (url && shoppingUrl(url)) void read(url);
          else if (url)
            setError(
              "Could not load this image. Copy the image or drop a downloaded file.",
            );
        }}
      >
        <div className={`wish-photo-sample ${logo ? "wish-photo-logo" : ""}`}>
          {reading ? (
            <LoaderCircle className="spin" size={22} aria-hidden="true" />
          ) : image ? (
            <img
              src={image}
              alt={t(logo ? "Site icon preview" : "Photo preview")}
            />
          ) : (
            <ImagePlus size={22} aria-hidden="true" />
          )}
        </div>
        <div className="wish-photo-content">
          <p>{t("Drop an image here or paste it with Ctrl+V.")}</p>
          <div className="wish-photo-actions">
            <button
              type="button"
              className="button small"
              disabled={disabled || reading}
              onClick={() => input.current?.click()}
            >
              {t(image ? "Replace image" : "Choose image")}
            </button>
            {image && removeLabel !== null && (
              <button
                type="button"
                className="text-button"
                disabled={disabled || reading}
                onClick={() => {
                  setError("");
                  onChange(null);
                }}
              >
                {removeLabel ?? t("Remove photo")}
              </button>
            )}
          </div>
        </div>
        <input
          ref={input}
          hidden
          type="file"
          accept={formats.join(",")}
          aria-label={t("Choose image")}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void read(file);
          }}
        />
      </div>
      {error && (
        <p className="wish-error" role="alert">
          {t(error)}
        </p>
      )}
    </div>
  );
}
