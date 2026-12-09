import { PageLoading } from "../components/page-loading.jsx";
import { Select } from "antd";
import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Card, Form } from "../components/antd.jsx";
import {
  ArrowLeftOutlined as ArrowBack,
  ArrowRightOutlined as ArrowForward,
  CommentOutlined as ChatBubbleOutline,
  BulbOutlined as LightbulbOutline,
  EditOutlined as Edit,
  CloseOutlined as Close,
  ReadOutlined as MenuBook,
} from "@ant-design/icons";
import { renderComponent } from "../components/view.jsx";
import "./assistant/teacher.scss";

const Glyph = ({ src: Icon, ...props }) => <Icon aria-hidden="true" {...props} />;
const PdfReader = lazy(() => import("./pdf-reader.jsx").then((module) => ({ default: module.PdfReader })));
function PageText({ text, quote }) {
  const anchor = quote ? text.indexOf(quote) : -1;
  let cursor = 0,
    section = 0;
  return text.split(/\n\s*\n/).map((block, index) => {
    const start = text.indexOf(block, cursor);
    cursor = start + block.length;
    const match = block.match(/^(#{1,3})\s+([^\n]+)(?:\n([\s\S]*))?$/);
    const tagged = (value, offset) => {
      if (
        anchor < 0 ||
        offset + value.length <= anchor ||
        offset >= anchor + quote.length
      )
        return value;
      const left = Math.max(0, anchor - offset),
        right = Math.min(value.length, anchor + quote.length - offset);
      return (
        <>
          {value.slice(0, left)}
          <mark>{value.slice(left, right)}</mark>
          {value.slice(right)}
        </>
      );
    };
    if (match)
      return match[1].length === 1 ? (
        <div key={index}>
          <h2>{tagged(match[2], start + block.indexOf(match[2]))}</h2>
          {match[3] && (
            <p className="lead">
              {tagged(match[3], start + block.indexOf(match[3]))}
            </p>
          )}
        </div>
      ) : (
        <section key={index}>
          <div className="section-heading">
            <span>{String(++section).padStart(2, "0")}</span>
            <h3>{tagged(match[2], start + block.indexOf(match[2]))}</h3>
          </div>
          {match[3] && (
            <p>{tagged(match[3], start + block.indexOf(match[3]))}</p>
          )}
        </section>
      );
    return <p key={index}>{tagged(block, start)}</p>;
  });
}
export function renderReader(target, options) {
  renderComponent(
    target,
    <Reader key={`${options.course}:${options.doc.id}`} {...options} />,
  );
}

function Reader({
  locateVersion,
  doc,
  course,
  courseName,
  api,
  onAsk,
  onContext,
  onManage,
  onRead,
}) {
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const requested = Number(params.get("page")) || doc.lastReadPage;
  const [pdfPageCount, setPdfPageCount] = useState(null);
  const pages = doc.ext === ".pdf" && pdfPageCount
    ? Array.from({ length: pdfPageCount }, (_, index) =>
      doc.pages.find((item) => item.page === index + 1) || { page: index + 1 })
    : doc.pages;
  const initial = Math.max(
    0,
    pages.findIndex((page) => page.page === requested),
  );
  const [index, setIndex] = useState(initial),
    [noteOpen, setNoteOpen] = useState(false),
    [info, setInfo] = useState(null),
    [selection, setSelection] = useState(null),
    [message, setMessage] = useState("");
  const [note, setNote] = useState(""),
    [saveState, setSaveState] = useState("");
  const article = useRef(),
    input = useRef(),
    noteState = useRef(null),
    timer = useRef(),
    saveChain = useRef(Promise.resolve()),
    mounted = useRef(true);
  const page = pages[index];
  const source = params.get("quote") || "";
  const endpoint = `training/documents/${doc.id}/reading?course=${encodeURIComponent(course)}`;
  const ref = {
    document: doc.id,
    page: page?.page,
    name: doc.title || doc.name,
  };
  const originalPdf =
    doc.ext === ".pdf"
      ? `/api/documents/${doc.id}/file?course=${encodeURIComponent(course)}&view=1`
      : null;
  const flush = () => {
    clearTimeout(timer.current);
    const item = noteState.current;
    if (!item || item.text === item.saved) return saveChain.current;
    saveChain.current = saveChain.current.then(async () => {
      if (item.text === item.saved) return;
      const text = item.text;
      if (mounted.current) setSaveState("正在保存…");
      try {
        const saved = await api(endpoint, {
          page: item.page,
          note: text,
          revision: item.revision,
        });
        item.revision = saved.note.revision;
        item.saved = text;
        item.failed = false;
        if (mounted.current && noteState.current === item) {
          setSaveState(item.text === text ? "已保存" : "");
          setMessage("");
        }
      } catch (error) {
        if (mounted.current) setSaveState(error.message);
        item.failed = true;
      }
    });
    return saveChain.current;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      flush();
      mounted.current = false;
      onContext(null);
    };
  }, []);
  useEffect(() => {
    let active = true;
    setInfo(null);
    setNoteOpen(false);
    setSelection(null);
    setMessage("");
    noteState.current = null;
    setNote("");
    if (!page) return;
    onContext(ref);
    if (!doc.pages.some((item) => item.page === page.page)) return;
    api(`${endpoint}&page=${page.page}`)
      .then((result) => {
        if (!active) return;
        noteState.current = {
          page: page.page,
          text: result.note.text,
          saved: result.note.text,
          revision: result.note.revision,
        };
        setNote(result.note.text);
        setInfo(result);
        setSaveState(
          result.note.text ? "已保存" : "写下自己的理解，会自动保存。",
        );
      })
      .catch((error) => active && setMessage(error.message));
    api(endpoint, { page: page.page }).catch(
      (error) => active && setMessage(error.message),
    );
    return () => {
      active = false;
    };
  }, [page?.page]);
  useLayoutEffect(() => {
    article.current?.querySelector("mark")?.scrollIntoView({ block: "center" });
  }, [source, page?.page, locateVersion]);
  useEffect(() => {
    const next = pages.findIndex((item) => item.page === requested);
    if (next >= 0 && next !== index)
      flush().then(() => {
        if (!noteState.current?.failed && mounted.current) setIndex(next);
      });
  }, [requested, source, pdfPageCount]);
  const changePage = async (next) => {
    if (next < 0 || next >= pages.length) return;
    await flush();
    if (noteState.current?.failed) {
      setMessage("笔记还没保存好，请先重试或复制保留。");
      return;
    }
    setIndex(next);
    const hash = `#document/${doc.id}?page=${pages[next].page}`;
    history.replaceState(null, "", hash);
    window.scrollTo({ top: 0 });
  };
  const capture = (root = article.current) => {
    const selected = window.getSelection();
    if (
      !selected?.rangeCount ||
      selected.isCollapsed ||
      !root?.contains(selected.anchorNode) ||
      !root.contains(selected.focusNode)
    ) {
      setSelection(null);
      return;
    }
    const quote = selected.toString().trim().slice(0, 600);
    if (!quote) {
      setSelection(null);
      return;
    }
    const rect = selected.getRangeAt(0).getBoundingClientRect();
    setSelection({
      ...ref,
      quote,
      left: Math.max(12, Math.min(rect.left, innerWidth - 180)),
      top: Math.max(12, Math.min(rect.bottom + 8, innerHeight - 54)),
    });
  };
  const askSelection = () => {
    onAsk({ reference: selection, initialQuestion: "这句话怎么理解？" });
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  };
  const text = page?.text || "这一页还没有可读文字，请先读取资料。";
  const highlighted = <PageText key={source ? locateVersion + source : "text"} text={text} quote={source} />;
  const practice = async () => {
    if (!info?.related.items.length) {
      setMessage(info?.related.reason || "这一页还没有明确对应的可练习题目。");
      return;
    }
    await flush();
    if (noteState.current?.failed) return;
    try {
      const session = await api(endpoint, {
        action: "practice",
        page: page.page,
        question: info.related.items[0].id,
      });
      location.hash = `#session/${session.id}`;
    } catch (error) {
      setMessage(error.message);
    }
  };
  const toggleNotes = () => {
    setNoteOpen(!noteOpen);
    if (!noteOpen) setTimeout(() => input.current?.focus(), 0);
  };
  return (
    <div className="reader-view">
      <div className="topline">
        <span>
          {courseName}
          <span className="breadcrumb-divider">/</span>阅读资料
        </span>
      </div>
      <Button
        variant="tertiary"
        className="back-link"
        onClick={async () => {
          await flush();
          if (!noteState.current?.failed) location.hash = "#sources";
        }}
      >
        <Glyph src={ArrowBack} />
        我的资料
      </Button>
      <div className="reading-header">
        <div>
          <p className="eyebrow">{courseName} · 章节讲义</p>
          <h1>{doc.title || doc.name}</h1>
          {doc.version && <p className="muted">{doc.version}</p>}
        </div>
        <Button
          variant="outline-primary"
          className="reader-button"
          id="ask-this-document"
          onClick={() => onAsk({ reference: ref })}
        >
          <Glyph src={ChatBubbleOutline} />
          问老师
        </Button>
      </div>
      <div className="reading-tools">
        <span>
          第 {index + 1} / {pages.length || 1} 页
          {page && page.page !== index + 1 ? ` · 原资料第 ${page.page} 页` : ""}
        </span>
        <span>选中不懂的句子，就能请老师讲讲</span>
        {!originalPdf && pages.length > 1 && <Select
          aria-label="跳到资料页"
          value={index}
          showSearch={{ optionFilterProp: "label" }}
          options={pages.map((item, position) => ({ value: position, label: `第 ${item.page} 页` }))}
          onChange={changePage}
        />}
      </div>
      <div className="reader-actions">
        <Button
          className="reader-button"
          variant="outline-primary"
          disabled={!page?.text?.trim()}
          onClick={() =>
            onAsk({
              reference: { ...ref, pageOnly: true },
              initialQuestion: "请梳理这一页的重点，用容易理解的话讲讲。",
              send: true,
            })
          }
        >
          <Glyph src={LightbulbOutline} />
          梳理这一页
        </Button>
        <Button
          className="reader-button"
          variant="outline-primary"
          disabled={!info}
          onClick={toggleNotes}
        >
          <Glyph src={Edit} />
          记笔记{note.trim() ? " · 已记录" : ""}
        </Button>
        <Button
          className="reader-text-action"
          variant="tertiary"
          onClick={practice}
        >
          练一道相关题
          <Glyph src={ArrowForward} />
        </Button>
      </div>
      {noteOpen && (
        <Card className="reader-notes" hasBody>
          <Form.Group controlId="reader-note">
            <Form.Label>记下自己的理解</Form.Label>
            <Form.Control
              as="textarea"
              ref={input}
              rows={3}
              maxLength={4000}
              value={note}
              onChange={(event) => {
                const text = event.target.value;
                setNote(text);
                noteState.current.text = text;
                noteState.current.failed = false;
                setSaveState("还没保存");
                clearTimeout(timer.current);
                timer.current = setTimeout(flush, 700);
              }}
              onBlur={flush}
            />
          </Form.Group>
          <small role="status">{saveState}</small>
          {noteState.current?.failed && (
            <Button
              variant="link"
              onClick={() => {
                noteState.current.failed = false;
                flush();
              }}
            >
              重试保存
            </Button>
          )}
        </Card>
      )}
      <Card
        as="article"
        hasBody={false}
        className="reading-page"
        data-reading-page={page?.page}
        id={`reading-page-${page?.page}`}
      >
        {originalPdf && <Suspense fallback={<PageLoading>正在打开 PDF 阅读器</PageLoading>}><PdfReader
          url={originalPdf}
          page={page?.page || 1}
          onLoad={setPdfPageCount}
          onPageChange={(number) => changePage(number - 1)}
          locateVersion={locateVersion}
          quote={source}
          onSelection={capture}
        /></Suspense>}
        <div className="paper-label">{doc.label || "学习讲义"}</div>
        {originalPdf ? (
          <details className="pdf-extracted-text" open={Boolean(source)}>
            <summary>查看提取文字，可选中内容向老师提问</summary>
            <div
              className="reader-text"
              ref={article}
              onMouseUp={() => capture()}
              onKeyUp={() => capture()}
              onTouchEnd={() => setTimeout(capture, 50)}
            >
              {highlighted}
            </div>
          </details>
        ) : (
          <div
            className="reader-text"
            ref={article}
            onMouseUp={() => capture()}
            onKeyUp={() => capture()}
            onTouchEnd={() => setTimeout(capture, 50)}
          >
            {highlighted}
          </div>
        )}
        <div className="paper-bottom">
          <span>
            {doc.title || doc.name} · 第 {page?.page || 1} 页
          </span>
          <span>
            {doc.ext === ".pdf" ? "PDF 原文 · 提取文字供辅助阅读" : "资料原文"}
          </span>
        </div>
      </Card>
      {selection && (
        <Button
          className="selection-action"
          style={{ left: selection.left, top: selection.top }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={askSelection}
        >
          <Glyph src={ChatBubbleOutline} />
          请老师讲讲
        </Button>
      )}
      {!originalPdf && <div className="page-controls">
        <Button
          className="reader-button"
          variant="outline-primary"
          disabled={index === 0}
          onClick={() => changePage(index - 1)}
        >
          上一页
        </Button>
        <span>
          第 {index + 1} 页，共 {pages.length || 1} 页
        </span>
        <Button
          className="reader-button"
          variant="outline-primary"
          disabled={index >= pages.length - 1}
          onClick={() => changePage(index + 1)}
        >
          下一页
        </Button>
      </div>}
      {message && (
        <p className="reader-message" role="status">
          {message}
        </p>
      )}
      <div className="quiet-action">
        <Button
          variant="tertiary"
          className="reader-text-action"
          onClick={onManage}
        >
          管理这份资料
        </Button>
        {doc.status !== "extracted" && (
          <Button variant="outline-primary" onClick={onRead}>
            开始读取资料
          </Button>
        )}
      </div>
    </div>
  );
}
