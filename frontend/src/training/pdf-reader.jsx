import { PageLoading } from "../components/page-loading.jsx";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, Form } from "../components/antd.jsx";
import { getDocument, GlobalWorkerOptions, TextLayer } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import "./pdf-reader.scss";

GlobalWorkerOptions.workerSrc = workerUrl;
const resources = `${import.meta.env.BASE_URL}pdfjs/`;

// Keep the canvas and selectable text on the same PDF viewport. Only the
// current page is rendered, and cancelled renders never replace a newer page.
export function PdfReader({ url, page, onPageChange, onLoad, quote, locateVersion, onSelection }) {
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState("");
  const [rendering, setRendering] = useState(true);
  const [retry, setRetry] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState("fit");
  const [actualScale, setActualScale] = useState(1);
  const [jump, setJump] = useState(String(page));
  const [renderedPage, setRenderedPage] = useState(null);
  const viewport = useRef();
  const surface = useRef();
  const displayed = useRef(null);

  useEffect(() => setJump(String(page)), [page]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    setPdf(null);
    setError("");
    setRenderedPage(null);
    displayed.current = null;
    surface.current.replaceChildren();
    const task = getDocument({
      url,
      cMapUrl: `${resources}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${resources}standard_fonts/`,
      wasmUrl: `${resources}wasm/`,
      isEvalSupported: false,
    });
    task.promise.then((document) => {
      if (!active) return;
      setPdf(document);
      onLoad(document.numPages);
    }).catch((cause) => {
      if (!active) return;
      if (/worker|module script|MIME/i.test(cause.message || ""))
        setError("PDF 阅读组件没有加载成功。请重新运行“启动学习.ps1”更新服务，再刷新页面。");
      else if (cause.name === "PasswordException")
        setError("这份 PDF 已加密，请先导入可阅读的版本。");
      else if (cause.name === "InvalidPDFException")
        setError("原文件无法识别为 PDF，请检查文件是否完整，或重新导入。");
      else setError("PDF 没有打开，请重试；也可以下载原文件，或展开下方提取文字继续阅读。");
    });
    return () => {
      active = false;
      task.destroy().catch(() => {});
    };
  }, [url, retry, onLoad]);
  useEffect(() => {
    if (!pdf || !width) return;
    let active = true, renderTask, textLayer;
    setRendering(true);
    setRenderedPage(null);
    setError("");
    // Keep the current page visible during resize/zoom. Clear only when the
    // document or page changes, so a selection cannot refer to an older page.
    if (displayed.current?.pdf !== pdf || displayed.current?.page !== page)
      surface.current.replaceChildren();
    const render = async () => {
      const original = await pdf.getPage(page);
      if (!active) return;
      const base = original.getViewport({ scale: 1 });
      const scale = zoom === "fit" ? Math.max(0.1, (width - 32) / base.width) : zoom;
      const view = original.getViewport({ scale });
      const canvas = document.createElement("canvas");
      const ratio = Math.min(window.devicePixelRatio || 1, 2,
        Math.sqrt(16000000 / (view.width * view.height)));
      canvas.width = Math.ceil(view.width * ratio);
      canvas.height = Math.ceil(view.height * ratio);
      canvas.style.width = `${view.width}px`;
      canvas.style.height = `${view.height}px`;
      canvas.setAttribute("aria-hidden", "true");
      const sheet = document.createElement("div");
      sheet.className = "pdf-sheet";
      sheet.style.width = `${view.width}px`;
      sheet.style.height = `${view.height}px`;
      sheet.style.setProperty("--total-scale-factor", view.scale * view.userUnit);
      const text = document.createElement("div");
      text.className = "pdf-text-layer";
      sheet.append(canvas, text);
      renderTask = original.render({
        canvasContext: canvas.getContext("2d"),
        viewport: view,
        transform: [ratio, 0, 0, ratio, 0, 0],
      });
      textLayer = new TextLayer({
        textContentSource: original.streamTextContent(),
        container: text,
        viewport: view,
      });
      await Promise.all([renderTask.promise, textLayer.render()]);
      if (!active) return;
      surface.current.replaceChildren(sheet);
      displayed.current = { pdf, page };
      viewport.current.scrollTo(0, 0);
      setActualScale(scale);
      setRenderedPage(page);
      setRendering(false);
    };
    render().catch(() => {
      if (active) {
        setError("这一页没有显示出来，请重试或查看提取文字。");
        setRendering(false);
      }
    });
    return () => {
      active = false;
      renderTask?.cancel();
      textLayer?.cancel();
    };
  }, [pdf, page, width, zoom, retry]);
  useEffect(() => {
    const spans = [...surface.current.querySelectorAll(".pdf-text-layer span")];
    const previous = surface.current.querySelectorAll(".pdf-source-highlight");
    previous.forEach((span) => span.classList.remove("pdf-source-highlight"));
    // Commit the reset so selecting the same citation can replay its highlight.
    if (previous.length) surface.current.getBoundingClientRect();
    if (!quote || renderedPage !== page) return;
    const compact = (text) => text.replace(/\s/g, "");
    const needle = compact(quote);
    const start = spans.map((span) => compact(span.textContent)).join("").indexOf(needle);
    if (!needle || start < 0) return;
    let position = 0, first;
    for (const span of spans) {
      const end = position + compact(span.textContent).length;
      if (end > start && position < start + needle.length) {
        span.classList.add("pdf-source-highlight");
        first ||= span;
      }
      position = end;
    }
    first?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [quote, locateVersion, renderedPage, page, actualScale]);

  const ready = Boolean(pdf);
  return (
    <section className="pdf-reader" aria-label="PDF 阅读器">
      <div className="pdf-toolbar" role="group" aria-label="PDF 阅读工具">
        <Button variant="outline-primary" disabled={!ready || page <= 1}
          onClick={() => onPageChange(page - 1)}>上一页</Button>
        <Form className="pdf-page-jump" onSubmit={(event) => {
          event.preventDefault();
          const next = Number(jump);
          if (Number.isInteger(next) && next >= 1 && next <= pdf?.numPages)
            onPageChange(next);
        }}>
          <Form.Label htmlFor="pdf-page-number">页码</Form.Label>
          <Form.Control id="pdf-page-number" type="number" min={1}
            max={pdf?.numPages || 1} value={jump} disabled={!ready}
            onChange={(event) => setJump(event.target.value)} />
          <span>/ {pdf?.numPages || "—"}</span>
          <Button type="submit" variant="outline-primary" disabled={!ready}>跳转</Button>
        </Form>
        <Button variant="outline-primary" disabled={!ready || page >= pdf.numPages}
          onClick={() => onPageChange(page + 1)}>下一页</Button>
        <div className="pdf-zoom" role="group" aria-label="缩放">
          <Button variant="outline-primary" aria-label="缩小" disabled={!ready || actualScale <= 0.25}
            onClick={() => setZoom(Math.max(0.25, actualScale - 0.25))}>−</Button>
          <span>{Math.round(actualScale * 100)}%</span>
          <Button variant="outline-primary" aria-label="放大" disabled={!ready || actualScale >= 3}
            onClick={() => setZoom(Math.min(3, actualScale + 0.25))}>＋</Button>
          <Button variant="outline-primary" disabled={!ready} onClick={() => setZoom("fit")}>
            适应宽度
          </Button>
        </div>
        <a
          className="pdf-original-link"
          href={`${url}#page=${page}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          在新窗口打开原 PDF
        </a>
      </div>
      {error ? <Alert variant="warning">
        <p>{error}</p>
        <Button variant="outline-primary" onClick={() => setRetry((value) => value + 1)}>重试打开 PDF</Button>
        <Button as="a" variant="link" href={url.replace("&view=1", "")}>下载原文件</Button>
      </Alert> : null}
      <div className="pdf-viewport" ref={viewport} aria-busy={rendering && !error}
        tabIndex={0} aria-label={`PDF 第 ${page} 页`}>
        {!error && (rendering || !ready) && <PageLoading className="pdf-loading">正在打开第 {page} 页…</PageLoading>}
        <div className="pdf-surface" ref={surface} data-pdf-page={renderedPage}
          onMouseUp={(event) => onSelection(event.currentTarget)}
          onKeyUp={(event) => onSelection(event.currentTarget)} />
      </div>
    </section>
  );
}
