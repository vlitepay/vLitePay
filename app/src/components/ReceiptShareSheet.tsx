"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Loader2, Share2 } from "lucide-react";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { renderReceiptImage, type ReceiptImageTheme } from "@/lib/receiptImage";
import { notify } from "@/lib/notify";

export interface ReceiptShareSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  rows: { label: string; value: string }[];
  /** Only for a receipt created just now; a receipt reopened from history has no trustworthy time, so none is drawn. */
  dateLabel?: string;
}

const FILE_NAME = "vlitepay-receipt.png";

/**
 * Preview, save and share a branded receipt image (dark or light). The image is drawn on a canvas from the receipt's own rows,
 * so it never includes anything that isn't already on screen. Sharing uses the native share sheet with the image attached when
 * the device supports it, and falls back to saving the file.
 */
export function ReceiptShareSheet({ open, onClose, title, subtitle, rows, dateLabel }: ReceiptShareSheetProps) {
  const [theme, setTheme] = useState<ReceiptImageTheme>("dark");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // Start on whichever theme the app is showing each time the sheet opens.
  useEffect(() => {
    if (open) setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, [open]);

  const rowsKey = useMemo(() => JSON.stringify(rows), [rows]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setBusy(true);
    setFailed(false);
    renderReceiptImage({ theme, title, subtitle, rows, dateLabel })
      .then((b) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(b);
        setBlob(b);
        setUrl(objectUrl);
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // rows is compared by content through rowsKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, theme, title, subtitle, rowsKey, dateLabel]);

  const save = useCallback(() => {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [url]);

  const share = useCallback(async () => {
    if (!blob) return;
    const file = new File([blob], FILE_NAME, { type: "image/png" });
    if (typeof navigator !== "undefined" && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "vLitePay receipt", text: title });
        return;
      } catch (err) {
        // Closing the share sheet is not an error; anything else falls back to saving.
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    save();
    notify({ category: "system", title: "Saved", message: "Your receipt image was saved." });
  }, [blob, save, title]);

  return (
    <HomeActionSheet
      open={open}
      title="Share receipt"
      onClose={onClose}
      layer={90}
      sheetClassName="flex flex-col max-h-[92dvh]"
      bodyClassName="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      footer={
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={save} disabled={!url || busy} className="btn-vlite-secondary min-h-[48px]">
            <Download size={16} aria-hidden /> Save image
          </button>
          <button type="button" onClick={share} disabled={!blob || busy} className="btn-vlite-primary min-h-[48px]">
            <Share2 size={16} aria-hidden /> Share
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <SegmentedTabs
          layoutId="receipt-share-theme"
          value={theme}
          onChange={setTheme}
          options={[
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
          ]}
        />
        <div className="relative mx-auto w-full max-w-[300px] aspect-[4/5] rounded-3xl overflow-hidden shadow-card dark:shadow-card-dark bg-black/5 dark:bg-white/5">
          {url && !failed && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="Receipt preview" className="h-full w-full object-contain" />
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 className="animate-spin text-vlite-cyan" size={28} aria-label="Preparing image" />
            </div>
          )}
          {failed && <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-ink-muted">Couldn&apos;t prepare the image. Try again.</p>}
        </div>
      </div>
    </HomeActionSheet>
  );
}
