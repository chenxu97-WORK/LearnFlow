import { FilePicker } from "../../components/antd.jsx";
import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createRoot } from "react-dom/client";
import TweenOne from "rc-tween-one/es/TweenOne";
import ThoughtChain from "@ant-design/x/es/thought-chain";
import Prompts from "@ant-design/x/es/prompts";
import Bubble from "@ant-design/x/es/bubble";
import ActionsCopy from "@ant-design/x/es/actions/ActionsCopy";
import { Button, Form, LearningConfigProvider } from "../../components/antd.jsx";
import {
  CommentOutlined as ChatBubbleOutline,
  ExpandOutlined as OpenInFull,
  CompressOutlined as CloseFullscreen,
  MinusOutlined as Remove,
  CloseOutlined as Close,
  ArrowUpOutlined as ArrowUpward,
  ReadOutlined as MenuBook,
  ArrowRightOutlined as ArrowForward,
  FileTextOutlined as FormatQuote,
  PaperClipOutlined as PaperClip,
} from "@ant-design/icons";
import { TeacherModel } from "./model.js";
import "./teacher.scss";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const subscribeMotion = (notify) => {
  reducedMotion.addEventListener("change", notify);
  return () => reducedMotion.removeEventListener("change", notify);
};
const prefersReducedMotion = () => reducedMotion.matches;
const panelEntrance = { type: "from", opacity: 0, y: 8, duration: 180 };

let singleton;
const Glyph = ({ src: Icon, ...props }) => <Icon aria-hidden="true" {...props} />;
const IconButton = ({ label, icon, onClick, ...props }) => (
  <Button
    variant="tertiary"
    className="teacher-icon-button"
    aria-label={label}
    title={label}
    onClick={onClick}
    {...props}
  >
    <Glyph src={icon} />
  </Button>
);

export class DocumentQAView {
  constructor(environment) {
    if (singleton) {
      singleton.model.environment = {
        ...singleton.model.environment,
        ...environment,
      };
      return singleton;
    }
    singleton = this;
    this.model = new TeacherModel(environment);
    createRoot(document.querySelector("#teacher-host")).render(
      <LearningConfigProvider><Teacher model={this.model} /></LearningConfigProvider>,
    );
  }
  open = (options) => this.model.open(options);
  setContext = (context) => this.model.setContext(context);
  close = () => this.model.close();
}

function AnswerProcess({ sourceCount, answer, checking, drafting }) {
  const retrieved = Number.isInteger(sourceCount);
  const items = [{
    key: "retrieve",
    title: retrieved
      ? sourceCount ? `找到 ${sourceCount} 段相关资料` : "未找到相关讲义片段"
      : "正在查找相关资料",
    status: retrieved ? "success" : "loading",
  }];
  if (retrieved) items.push({
    key: "answer",
    title: answer || checking ? "已收到回答" : drafting ? "正在生成草稿" : "正在准备回答",
    status: answer || checking ? "success" : "loading",
  });
  if (checking || answer?.status === "answered") items.push({
    key: "verify",
    title: !answer ? "正在核对回答与出处" : answer.citations.length ? `已核对回答及 ${answer.citations.length} 处引用` : "已核对回答",
    status: answer ? "success" : "loading",
  });
  const chain = <ThoughtChain items={items} line="solid" />;
  return answer ? (
    <details className="teacher-process">
      <summary><span className="phase-check" aria-hidden="true">✓</span>回答过程{answer.citations.length > 0 && ` · ${answer.citations.length} 处引用`}</summary>
      {chain}
    </details>
  ) : (
    <div className="teacher-live-process">
      <div aria-live="polite" aria-atomic="true" className="teacher-phase">
        <span aria-hidden="true" className={retrieved ? "phase-check" : "phase-dot"}>{retrieved ? "✓" : ""}</span><strong className="phase-label" key={items.at(-1).title}>{items.at(-1).title}</strong>
      </div>
    </div>
  );
}

function Citation({ model, turn, index }) {
  const source = turn.answer.citations[index];
  return (
    <Button variant="outline-primary" className="citation"
      data-qa-source={`${turn.id}:${index}`} onClick={() => model.source(turn, index)}>
      <Glyph src={MenuBook} />
      <span>
        <span className="citation-name">{source.name} · 第 {source.page} 页</span>
        <small className="citation-excerpt">{source.quote}</small>
      </span>
      <Glyph src={ArrowForward} />
    </Button>
  );
}

function Teacher({ model }) {
  const reduceMotion = useSyncExternalStore(subscribeMotion, prefersReducedMotion);
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot);
  const data = model.course(),
    busy = model.busy.get(state.course),
    failure = model.failures.get(state.course),
    status = model.statuses.get(state.course);
  const [mention, setMention] = useState(null);
  const [activeOption, setActiveOption] = useState(0);
  const followLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
  const text = busy?.draftAnswer || "";
  const paragraphEnd = text.lastIndexOf("\n");
  const draft = busy?.checking ? text : paragraphEnd >= 0 ? text.slice(0, paragraphEnd).trimEnd() : "";
  const input = useRef(),
    messagesBody = useRef();
  const [imageDropActive, setImageDropActive] = useState(false);
  const conversationState = useRef();
  const verified = model.verified.has(state.course);
  const canSend =
    !busy &&
    (data.draft.trim().length > 0 || Boolean(data.image)) &&
    status?.available && status.configured;
  useLayoutEffect(() => {
    const app = document.querySelector(".learning-app");
    app.classList.toggle("has-teacher", state.open);
    app.classList.toggle("teacher-wide", state.open && state.wide);
    document
      .querySelector("#qa-launcher")
      ?.setAttribute("aria-expanded", String(state.open));
  }, [state.open, state.wide]);
  useEffect(() => {
    if (!state.open) return;
    input.current?.focus();
    const keydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        model.close();
      }
    };
    window.addEventListener("keydown", keydown);
    const timer = setInterval(() => model.refresh(), 10000);
    return () => {
      window.removeEventListener("keydown", keydown);
      clearInterval(timer);
    };
  }, [state.open, state.course]);
  useEffect(() => {
    setMention(null);

  }, [state.course, state.open]);
  useLayoutEffect(() => {
    const previous = conversationState.current;
    if (state.open && verified && messagesBody.current) {
      const restore =
        !previous?.open ||
        previous.course !== state.course ||
        !previous.verified;
      const body = messagesBody.current;
      if (restore) {
        body.scrollTop = data.scroll ?? body.scrollHeight;
        followLatest.current = body.scrollHeight - body.scrollTop - body.clientHeight < 36;
        setShowLatest(!followLatest.current);
      } else if (followLatest.current) {
        body.scrollTop = body.scrollHeight;
      } else {
        setShowLatest(true);
      }
    }
    conversationState.current = {
      open: state.open,
      course: state.course,
      verified,
    };
  }, [state.open, state.course, data.turns.length, Boolean(busy), busy?.checking, busy?.sourceCount, draft, verified]);
  const selected = state.resources.find((item) => item.id === data.scope);
  const updateMention = (field) => {
    const end = field.selectionStart;
    const match = field.value.slice(0, end).match(/@([^\s@]*)$/u);
    setMention(match && end === field.selectionEnd
      ? { start: match.index, end, query: match[1] } : null);
    setActiveOption(0);
  };
  const mentionResources = state.resources.filter((resource) =>
    resource.name.toLowerCase().includes((mention?.query || "").toLowerCase()),
  );
  const statusMessage =
    failure?.message ||
    model.notices.get(state.course) ||
    (!status?.available ? status?.reason : !status.configured ? "老师暂时还没连接好，问题可以先写下来。" : "");
  const chooseResource = (resource) => {
    model.patch({
      scope: resource.id,
      quote: data.quote?.document === resource.id ? data.quote : null,
      draft: data.draft.slice(0, mention.start) + data.draft.slice(mention.end),
    });
    model.refresh();
    setMention(null);
    const field = document.getElementById("qa-question");
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(mention.start, mention.start);
    });
  };
  const submit = (event) => {
    event?.preventDefault();
    if (!canSend) return;
    const question = data.draft.trim() || "请看图回答。";
    if (failure?.scope === data.scope && data.draft.trim() === failure.request.question)
      model.ask(question, {
        retry: failure.request,
        turn: { scope: failure.scope },
      });
    else model.ask(question);
  };
  const addImage = (file) => {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      model.notices.set(state.course, "请选择 PNG、JPG 或 WebP 图片。");
      model.emit();
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      model.notices.set(state.course, "图片大小不能超过 5 MB。");
      model.emit();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      model.notices.delete(state.course);
      model.patch({ image: { dataUrl: reader.result, name: file.name } }, state.course);
    };
    reader.onerror = () => {
      model.notices.set(state.course, "图片读取失败，请重新选择。");
      model.emit();
    };
    reader.readAsDataURL(file);
  };
  const addImagesFromTransfer = (transfer) => {
    const file = [...(transfer?.files || [])].find((item) =>
      item.type.startsWith("image/"),
    );
    if (file) addImage(file);
  };
  const visibleTurns = model.verified.has(state.course) ? data.turns : [];
  const lastTeacher = visibleTurns.at(-1);
  return (
    <>
      {state.open && (
        <TweenOne component="section" animation={reduceMotion ? null : panelEntrance} resetStyle
          id="teacher-panel"
          className={`teacher-panel${verified && !visibleTurns.length && !busy && !mention && !data.image && !data.quote && !state.wide ? " teacher-empty" : ""}`}
          aria-label="问老师悬浮窗"
          data-qa-course={state.course}
        >
          <header className="teacher-header">
              <div className="teacher-title">
                <Glyph src={ChatBubbleOutline} />
                <h2>问老师</h2>
              </div>
            <div className="panel-controls">
              <IconButton
                label={state.wide ? "缩小对话窗口" : "放大对话窗口"}
                icon={state.wide ? CloseFullscreen : OpenInFull}
                onClick={() => model.emit({ wide: !state.wide })}
                id="qa-widen"
              />
              <IconButton
                label="收起问老师"
                icon={Remove}
                onClick={() => model.close()}
                id="qa-back"
              />
            </div>
          </header>
          <div
            className="conversation"
            id="qa-conversation"
            ref={messagesBody}
            onScroll={(event) => {
              const body = event.currentTarget;
              data.scroll = body.scrollTop;
              followLatest.current = body.scrollHeight - body.scrollTop - body.clientHeight < 36;
              setShowLatest(!followLatest.current);
            }}
          >
            <div id="qa-result">
              {verified && !visibleTurns.length && !busy && !data.draft && !data.image && !failure && (
                <Prompts title="想先聊什么？" vertical
                  items={(state.practice?.status === "active"
                    ? ["提醒我审题时该留意什么"]
                    : data.quote || state.context
                      ? ["用自己的话讲讲这段内容", "举一个便于理解的例子"]
                      : ["帮我梳理课程重点", "解释一个容易混淆的概念"]
                  ).map((label) => ({ key: label, label }))}
                  onItemClick={({ data: item }) => {
                    model.patch({ draft: item.label });
                    input.current?.focus();
                  }}
                />
              )}
              {visibleTurns.map((turn) => (
                <React.Fragment key={turn.id}>
                  <article className="chat-message student" aria-label="我的提问">
                    {turn.reference?.quote && (
                      <blockquote className="message-quote">
                        {turn.reference.quote}
                        <cite>
                          {turn.reference.name ||
                            state.resources.find(
                              (resource) =>
                                resource.id === turn.reference.document,
                            )?.name}{" "}
                          · 第 {turn.reference.page} 页
                        </cite>
                      </blockquote>
                    )}
                    {turn.imagePreview && (
                      <img
                        className="teacher-image-preview sent-image"
                        src={turn.imagePreview}
                        alt="我发送的图片"
                      />
                    )}
                    <Bubble placement="end" shape="corner" classNames={{ content: "question-bubble" }}
                      content={<p className="message-text">{turn.question}</p>} />
                  </article>
                  <article className="chat-message teacher qa-turn">
                    <div className="message-meta">
                      <span className="speaker"><Glyph src={ChatBubbleOutline} />{turn.local ? "审题建议" : "老师"}</span>
                      <ActionsCopy title="复制回答" text={turn.answer.answer} />
                    </div>
                    {Number.isInteger(turn.sourceCount) && (
                      <AnswerProcess sourceCount={turn.sourceCount} answer={turn.answer} />
                    )}
                    <Bubble variant="borderless" classNames={{ content: "answer-bubble" }}
                      content={<p className="message-text">{turn.answer.answer}</p>} />
                    {turn.answer.explanation && (
                      <details className="teacher-explanation">
                        <summary>再讲详细一点</summary>
                        <p className="message-text">
                          {turn.answer.explanation}
                        </p>
                      </details>
                    )}
                    {Boolean(turn.answer.citations.length) && (
                      <div className="citations">
                        <Citation model={model} turn={turn} index={0} />
                        {turn.answer.citations.length > 1 && <details>
                          <summary>其余 {turn.answer.citations.length - 1} 处原文</summary>
                          {turn.answer.citations.slice(1).map((ref, offset) =>
                            <Citation key={`${ref.document}:${offset}`} model={model} turn={turn} index={offset + 1} />
                          )}
                        </details>}
                      </div>
                    )}
                    {turn.sourceName && (
                      <p className="teacher-status">出处：{turn.sourceName}</p>
                    )}
                    {turn === lastTeacher &&
                      !turn.local &&
                      turn.kind !== "practice" && (
                        <div className="followups">
                          <Button
                            variant="outline-primary"
                            disabled={Boolean(busy)}
                            onClick={() => model.ask("讲简单一点。", { turn })}
                          >
                            讲简单一点
                          </Button>
                          <Button
                            variant="outline-primary"
                            disabled={Boolean(busy)}
                            onClick={() => model.ask("再举个例子。", { turn })}
                          >
                            举个例子
                          </Button>
                        </div>
                      )}
                  </article>
                </React.Fragment>
              ))}
            </div>
            {busy && (
              <div className="answering">
                <p className="pending-question">{busy.question}</p>
                <AnswerProcess sourceCount={busy.sourceCount} checking={busy.checking} drafting={Boolean(busy.draftAnswer)} />
                {draft && <div className="teacher-draft"><small>回答草稿 · 待核对</small><p className="message-text streaming-draft">{draft}</p></div>}
              </div>
            )}
            <p className="teacher-status" id="qa-message" role="status">
              {statusMessage}
              {failure && failure.scope === data.scope && !busy && <Button variant="link"
                disabled={!status?.available || !status.configured}
                onClick={() => model.ask(failure.request.question, { retry: failure.request, reference: failure.request.reference, turn: { scope: failure.scope } })}>
                重试上次提问
              </Button>}
            </p>
          </div>
          {showLatest && <Button className="teacher-latest" variant="link" onClick={() => {
            followLatest.current = true;
            messagesBody.current.scrollTop = messagesBody.current.scrollHeight;
            setShowLatest(false);
          }}>查看最新回答</Button>}
          <div
            className={`composer-area${imageDropActive ? " image-drop-active" : ""}`}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("Files"))
                return;
              event.preventDefault();
              setImageDropActive(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setImageDropActive(false);
            }}
            onDropCapture={(event) => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              event.stopPropagation();
              setImageDropActive(false);
              addImagesFromTransfer(event.dataTransfer);
            }}
          >
            {data.quote ? (
              <div className="composer-quote">
                <Glyph src={FormatQuote} />
                <div>
                  <p>{data.quote.quote}</p>
                  <small>
                    {data.quote.name} · 第 {data.quote.page} 页
                  </small>
                </div>
                <IconButton
                  label="移除引用"
                  icon={Close}
                  onClick={() => model.patch({ quote: null })}
                />
              </div>
            ) : null}
            <Form id="qa-form" onSubmit={submit}>
              {selected && (
                <Button variant="tertiary" className="selected-resource"
                  aria-label={`移除关联：${selected.name}`}
                  title={`移除关联：${selected.name}`}
                  onClick={() => { model.patch({ scope: "course" }); model.refresh(); }}>
                  <span>@{selected.name}</span><Glyph src={Close} />
                </Button>
              )}
              <Form.Control
                as="textarea"
                id="qa-question"
                ref={input}
                aria-label="提问"
                placeholder="提问，或输入 @ 关联讲义…"
                autoSize={{ minRows: 1, maxRows: 4 }}
                maxLength={500}
                value={data.draft}
                onChange={(event) => {
                  model.patch({ draft: event.target.value });
                  updateMention(event.target);
                }}
                onClick={(event) => updateMention(event.target)}
                onKeyUp={(event) => {
                  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) updateMention(event.target);
                }}
                onBlur={() => setMention(null)}
                onPaste={(event) => {
                  const image = [...(event.clipboardData?.items || [])]
                    .find((item) => item.type.startsWith("image/"))
                    ?.getAsFile();
                  if (image) {
                    event.preventDefault();
                    addImage(image);
                  }
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                  if (mention && ["Escape", "ArrowDown", "ArrowUp", "Enter"].includes(event.key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (event.key === "Escape") setMention(null);
                    else if (event.key === "Enter") {
                      if (mentionResources[activeOption]) chooseResource(mentionResources[activeOption]);
                    } else if (mentionResources.length) {
                      const offset = event.key === "ArrowDown" ? 1 : -1;
                      const next = (activeOption + offset + mentionResources.length) % mentionResources.length;
                      setActiveOption(next);
                      document.getElementById(`teacher-resource-${next}`)?.scrollIntoView({ block: "nearest" });
                    }
                    return;
                  }
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    submit();
                  }
                }}
              />
              {mention && (
                <div className="mention-menu" role="listbox" aria-label="选择讲义">
                  {mentionResources.map((resource, index) => (
                    <Button variant="tertiary" role="option" tabIndex={-1}
                      aria-selected={index === activeOption} id={`teacher-resource-${index}`}
                      className="mention-option" key={resource.id} data-guide-scope={resource.id}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => chooseResource(resource)}>
                      <Glyph src={MenuBook} /><span>{resource.name}</span>
                    </Button>
                  ))}
                  {!mentionResources.length && <span className="mention-empty">没有匹配的讲义</span>}
                </div>
              )}
              {data.image && (
                <div className="composer-image">
                  <img
                    className="teacher-image-preview"
                    src={data.image.dataUrl}
                    alt="待发送图片预览"
                  />
                  <span title={data.image.name}>{data.image.name}</span>
                  <IconButton
                    label="移除图片"
                    icon={Close}
                    onClick={() => model.patch({ image: null })}
                  />
                </div>
              )}
              <div className="composer-bottom">
                <div className="composer-actions">
                  <FilePicker accept="image/png,image/jpeg,image/webp" onFiles={([file]) => addImage(file)}><Button
                    className="image-upload-button"
                    variant="tertiary"
                    aria-label="添加图片"
                    title="添加图片，也可粘贴或拖入"
                    type="button"
                  >
                    <Glyph src={PaperClip} />
                  </Button></FilePicker>
                  <Button
                    className="send-button"
                    shape="circle"
                    title="发送问题（Enter），Shift+Enter 换行"
                    id="qa-send"
                    type="submit"
                    variant="primary"
                    disabled={!canSend}
                    aria-label={
                      failure?.scope === data.scope && data.draft.trim() === failure.request.question
                        ? "重试提问"
                        : "发送问题"
                    }
                  >
                    <Glyph src={ArrowUpward} />
                  </Button>
                </div>
              </div>
            </Form>
            {imageDropActive && (
              <div className="image-drop-hint" aria-live="polite">
                松开鼠标添加图片
              </div>
            )}
          </div>
        </TweenOne>
      )}
    </>
  );
}
