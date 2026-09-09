import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from "pdfjs-dist";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { useTranslation } from "./localization";

export function ChatFilePreview({ url, kind,regions=[] }: { url: string; kind: string;regions?:Array<{pageNumber:number;bbox:number[]}> }) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(
    Number(new URL(url, location.origin).hash.match(/page=(\d+)/)?.[1] || 1),
  );
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let disposed = false;
    let task: PDFDocumentLoadingTask | undefined;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setPdf(null);
    const load = async () => {
      if (kind === "data") {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("File unavailable");
        const value = await response.text();
        if (!disposed) {
          setText(value);
          setLoading(false);
        }
        return;
      }
      const moduleUrl = "/vendor/pdfjs/pdf.mjs";
      const pdfjs = await import(/* @vite-ignore */ moduleUrl);
      if (disposed) return;
      pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.mjs";
      task = pdfjs.getDocument({
        url: url.split("#")[0],
        isEvalSupported: false,
      });
      const document = await task!.promise;
      if (!disposed) {
        setPage((p) => Math.min(Math.max(p, 1), document.numPages));
        setPdf(document);
      }
    };
    void load().catch((e) => {
      if (!disposed) {
        setError(e.message);
        setLoading(false);
      }
    });
    return () => {
      disposed = true;
      controller.abort();
      void task?.destroy().catch(() => {});
    };
  }, [url, kind]);
  useEffect(() => {
    if (!pdf || !canvas.current) return;
    let disposed = false;
    let rendering: RenderTask | undefined;
    setLoading(true);
    setError("");
    container.current?.scrollTo({ top: 0 });
    const render = async () => {
      const pdfPage = await pdf.getPage(page);
      if (disposed || !canvas.current) return;
      const viewport = pdfPage.getViewport({ scale: 1.5 });
      canvas.current.height = viewport.height;
      canvas.current.width = viewport.width;
      rendering = pdfPage.render({ canvas: canvas.current, viewport });
      await rendering.promise;
    };
    void render()
      .catch((e) => {
        if (!disposed && e.name !== "RenderingCancelledException")
          setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
      rendering?.cancel();
    };
  }, [pdf, page]);
  return (
    <div className="chat-file-preview-body">
      {loading && (
        <p role="status">
          <LoaderCircle className="chat-spin" size={18} />
          {t("Loading preview", "正在加载预览")}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {kind === "data" ? (
        <pre>{text}</pre>
      ) : (
        <>
          <div className="chat-pdf-controls">
            <button
              disabled={page <= 1 || loading}
              aria-label={t("Previous page", "上一页")}
              onClick={() => setPage((p) => p - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              {page} / {pdf?.numPages || "—"}
            </span>
            <button
              disabled={!pdf || page >= pdf.numPages || loading}
              aria-label={t("Next page", "下一页")}
              onClick={() => setPage((p) => p + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="chat-pdf-canvas" ref={container}>
            <div className="chat-pdf-page"><canvas ref={canvas} />{regions.filter(r=>r.pageNumber===page&&r.bbox?.length===4&&r.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&r.bbox[2]>=r.bbox[0]&&r.bbox[3]>=r.bbox[1]).map((r,i)=><span className="chat-pdf-region" key={i} aria-label={t('Cited source region','引用原文区域')} style={{left:`${r.bbox[0]*100}%`,top:`${r.bbox[1]*100}%`,width:`${(r.bbox[2]-r.bbox[0])*100}%`,height:`${(r.bbox[3]-r.bbox[1])*100}%`}}/>)}</div>
          </div>
        </>
      )}
    </div>
  );
}
