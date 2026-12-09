import { Checkbox } from "antd";
import { Form, Button, Alert, Card, ChoiceField } from "../components/antd.jsx";
import { renderComponent, renderPage } from "../components/view.jsx";
export class TrainingAIView {
  constructor({ api, modal, onPractice }) {
    Object.assign(this, { api, modal, onPractice });
  }

  open({ route, course, document = false, pageCount = 1 }) {
    const pinnedRoute = `${route}?course=${encodeURIComponent(course)}`;
    this.modal(
      <div id="training-ai">
        <h2>{document ? "帮我梳理重点" : "换个方式讲讲"}</h2>
        <p className="subtle">
          {document
            ? "从这份资料中提炼重点，并附上页码与原文。"
            : "依据这道题已确认的答案和解析，补充一份更易懂的讲解。"}
          生成后会自动保存在本机，下次可以接着看。
        </p>
        {document ? (
          <>
            <div className="actions">
              <label className="field">
                <span>从第几页开始</span>
                <Form.Control
                  id="ai-start"
                  type="number"
                  min="1"
                  max={pageCount || 1}
                  defaultValue="1"
                />
              </label>
              <label className="field">
                <span>到第几页</span>
                <Form.Control
                  id="ai-end"
                  type="number"
                  min="1"
                  max={pageCount || 1}
                  defaultValue="1"
                />
              </label>
            </div>
            <p className="note">一次最多 5 页；扫描页请先读取文字。</p>
            <Button
              className="secondary"
              id="ai-load-range"
              type="button"
              variant="outline-primary"
            >
              查看这几页已保存的重点
            </Button>
          </>
        ) : (
          ""
        )}
        <div id="ai-message" role="status" aria-live="polite" />
        <div id="ai-saved" />
        <Button id="ai-preview" type="button">
          查看将要发送的内容
        </Button>
        <div id="ai-body" />
      </div>,
    );
    const host = window.document.querySelector("#training-ai");
    const message = host.querySelector("#ai-message");
    const body = host.querySelector("#ai-body");
    const saved = host.querySelector("#ai-saved");
    const previewButton = host.querySelector("#ai-preview");
    const rangeButton = host.querySelector("#ai-load-range");
    const visible = () =>
      host.isConnected && !window.document.querySelector("#dialog").hidden;
    const range = () =>
      document
        ? {
            start: Number(host.querySelector("#ai-start").value),
            end: Number(host.querySelector("#ai-end").value),
          }
        : {};
    let setFeedbackDisabled = () => {};
    const lock = (value) => {
      setFeedbackDisabled(value);
      previewButton.disabled = value;
      if (rangeButton) rangeButton.disabled = value;
      host.querySelectorAll('input[type="number"]').forEach((input) => {
        input.disabled = value;
      });
      host
        .querySelectorAll("#ai-note, #ai-save-annotation")
        .forEach((control) => {
          control.disabled = value;
        });
    };
    let busy = false,
      force = false,
      previousCallId = null,
      version = 0,
      noteDirty = false;
    const dialog = window.document.querySelector("#dialog");
    const lifetime = new AbortController();
    const warnBeforeClose = (event) => {
      if (
        noteDirty &&
        !window.confirm("笔记还没保存。确定关闭并放弃这些修改吗？")
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    dialog.addEventListener("cancel", warnBeforeClose, {
      signal: lifetime.signal,
    });
    window.addEventListener(
      "beforeunload",
      (event) => {
        if (noteDirty) {
          event.preventDefault();
          event.returnValue = "";
        }
      },
      { signal: lifetime.signal },
    );
    const cleanup = () => {
      lifetime.abort();
      observer.disconnect();
    };
    const observer = new MutationObserver(() => {
      if (!host.isConnected) cleanup();
    });
    observer.observe(dialog, { childList: true, subtree: true });
    dialog.addEventListener("close", cleanup, {
      once: true,
      signal: lifetime.signal,
    });
    const renderResult = (
      result,
      stale = false,
      annotation = {},
      related = { items: [], reason: "" },
    ) => {
      noteDirty = false;
      force = Boolean(result);
      previousCallId = result?.callId || null;
      if (!result) {
        renderPage(saved, "");
        previewButton.textContent = "查看将要发送的内容";
        return;
      }
      const date = new Date(result.createdAt).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false,
      });
      renderPage(
        saved,
        <>
          <section id="ai-result">
            <h3>{document ? "这几页的重点" : "补充讲解"}</h3>
            <p className="meta">
              {result.source.name}
              {document
                ? ` · 第 ${result.source.start}—${result.source.end} 页`
                : ""}
              <br />
              保存于 {date} · {result.model || result.provider}
            </p>
            {stale ? (
              <Alert className="warning" variant="warning" role="status">
                原文或题目已更新。这是之前保存的内容，使用前请重新核对，也可以重新生成。
              </Alert>
            ) : (
              ""
            )}
            <p className="note">
              已保存在本机。模型辅助内容，请结合原资料核对。
              {document
                ? "这份整理不会加入题库。"
                : "参考答案和原批改结果不会因此改变。"}
            </p>
            {result.kind === "material" ? (
              <>
                <p className="prose">{result.summary}</p>
                {result.points.map((point, index) => (
                  <Card key={index} className="panel">
                    <p className="prose">{point.text}</p>
                    <p className="meta">依据：第 {point.page} 页</p>
                    <blockquote className="prose">{point.quote}</blockquote>
                  </Card>
                ))}
              </>
            ) : (
              <div className="prose">{result.explanation}</div>
            )}
          </section>
          <Card id="ai-related" className="panel">
            <h3>学完练一练</h3>
            <p className="subtle">{related.reason}</p>
            {related.items.map((item) => (
              <article key={item.id} className="doc-row">
                <div>
                  <strong>{item.concept}</strong>
                  <p className="meta">{item.reason}</p>
                  <p className="source">出处：{item.source}</p>
                </div>
                <Button
                  className="secondary"
                  type="button"
                  data-ai-practice={item.id}
                  variant="outline-primary"
                >
                  练这道题
                </Button>
              </article>
            ))}
            {related.items.length > 1 ? (
              <Button
                onClick={() =>
                  startPractice(related.items.map((item) => item.id))
                }
                type="button"
                id="ai-practice-all"
              >
                练习这几道题
              </Button>
            ) : (
              ""
            )}
          </Card>
          <Form id="ai-annotation-form" className="panel">
            <h3>记下自己的理解</h3>
            <label className="field">
              <span>这份内容对你有帮助吗？</span>
              <div id="ai-feedback-host" />
            </label>
            <label className="field">
              <span>我的笔记（只保存在本机）</span>
              <Form.Control
                id="ai-note"
                rows="4"
                maxLength="4000"
                placeholder="记下自己的理解、疑问，或需要回查的地方"
                as="textarea"
                defaultValue={annotation.note || ""}
              />
            </label>
            <p className="note">
              笔记和反馈不会发给模型。标记有疑问后，请对照原资料核对；它不会改变题目的参考答案或成绩。
            </p>
            <Button id="ai-save-annotation" type="submit">
              保存笔记与反馈
            </Button>
            <p id="ai-note-status" role="status" aria-live="polite" />
          </Form>
        </>,
      );
      const form = saved.querySelector("#ai-annotation-form");
      const practiceButtons = saved.querySelectorAll(
        "[data-ai-practice], #ai-practice-all",
      );
      const startPractice = async (ids) => {
        if (busy) return;
        if (noteDirty) {
          message.textContent = "笔记还没保存，请先点“保存笔记与反馈”。";
          return;
        }
        busy = true;
        practiceButtons.forEach((button) => {
          button.disabled = true;
        });
        message.textContent = "正在准备练习…";
        try {
          const session = await this.api(pinnedRoute, {
            action: "practice",
            callId: result.callId,
            ids,
            ...(document
              ? { start: result.source.start, end: result.source.end }
              : {}),
          });
          if (visible()) await this.onPractice(session, course);
        } catch (error) {
          if (visible()) message.textContent = error.message;
        } finally {
          busy = false;
          if (visible())
            practiceButtons.forEach((button) => {
              button.disabled = false;
            });
        }
      };
      saved.querySelectorAll("[data-ai-practice]").forEach((button) => {
        button.onclick = () => startPractice([button.dataset.aiPractice]);
      });

      const note = form.querySelector("#ai-note");
      const feedbackHost = form.querySelector("#ai-feedback-host");
      const noteStatus = form.querySelector("#ai-note-status");
      let feedback =
        annotation.feedbackCallId === result.callId
          ? annotation.feedback || ""
          : "";
      setFeedbackDisabled = (disabled) => {
        if (!feedbackHost.isConnected) return;
        renderComponent(
          feedbackHost,
          <ChoiceField
            id="ai-feedback"
            aria-label="这份内容对你有帮助吗？"
            disabled={disabled}
            defaultValue={feedback}
            options={[
              { value: "", label: "暂不评价" },
              { value: "helpful", label: "有帮助" },
              { value: "issue", label: "有疑问，需要核对" },
            ]}
            onChange={(value) => {
              feedback = value;
              noteDirty = true;
              noteStatus.textContent = "还没保存，写好后点一下保存。";
            }}
          />,
        );
      };
      setFeedbackDisabled(false);
      let revision = annotation.revision || 0;
      if (annotation.updatedAt)
        noteStatus.textContent =
          "上次保存：" +
          new Date(annotation.updatedAt).toLocaleString("zh-CN", {
            timeZone: "Asia/Shanghai",
            hour12: false,
          });
      form.oninput = () => {
        noteDirty = true;
        noteStatus.textContent = "还没保存，写好后点一下保存。";
      };
      form.onsubmit = async (event) => {
        event.preventDefault();
        const button = form.querySelector("#ai-save-annotation");
        if (button.disabled) return;
        button.disabled = note.disabled = true;
        setFeedbackDisabled(true);
        noteStatus.textContent = "正在保存…";
        try {
          const updated = await this.api(pinnedRoute, {
            action: "annotation",
            callId: result.callId,
            ...(document
              ? { start: result.source.start, end: result.source.end }
              : {}),
            revision,
            note: note.value,
            feedback: feedback || null,
          });
          if (!form.isConnected) return;
          revision = updated.revision;
          note.value = updated.note;
          noteDirty = false;
          noteStatus.textContent = "笔记和反馈已保存。";
        } catch (error) {
          if (form.isConnected) noteStatus.textContent = error.message;
        } finally {
          if (form.isConnected) {
            button.disabled = note.disabled = false;
            setFeedbackDisabled(false);
          }
        }
      };
      previewButton.textContent = "重新生成，先查看发送内容";
    };
    const loadSaved = async (selected, ticket = ++version) => {
      if (!visible()) return;
      lock(true);
      message.textContent = "正在读取已保存的内容…";
      let generating = false;
      try {
        const query = selected ? `&${new URLSearchParams(selected)}` : "";
        const state = await this.api(pinnedRoute + query);
        if (!visible() || ticket !== version) return;
        if (document && !selected) {
          host.querySelector("#ai-start").value = state.source.start;
          host.querySelector("#ai-end").value = state.source.end;
        }
        renderResult(
          state.result,
          state.stale,
          state.annotation,
          state.related,
        );
        if (state.generating) {
          generating = true;
          message.textContent =
            "正在生成，完成后会自动保存。可以先关闭窗口，稍后回来查看。";
          setTimeout(() => {
            if (visible() && ticket === version) loadSaved(selected, ticket);
          }, 1500);
          return;
        }
        message.textContent = state.result
          ? "已打开保存的内容，没有再次调用模型。"
          : "这份内容还没有保存过，可以先生成一份。";
      } catch (error) {
        if (visible() && ticket === version)
          message.textContent = error.message;
      } finally {
        if (visible() && ticket === version) {
          lock(false);
          if (generating) setFeedbackDisabled(true);
          if (generating)
            host
              .querySelectorAll("#ai-note, #ai-save-annotation")
              .forEach((control) => {
                control.disabled = true;
              });
        }
      }
    };
    if (rangeButton)
      rangeButton.onclick = () => {
        if (noteDirty) {
          message.textContent = "笔记还没保存，请先点“保存笔记与反馈”。";
          return;
        }
        renderPage(body, "");
        loadSaved(range());
      };
    previewButton.onclick = async () => {
      if (busy) return;
      if (noteDirty) {
        message.textContent = "笔记还没保存，请先点“保存笔记与反馈”。";
        return;
      }
      ++version;
      busy = true;
      lock(true);
      renderPage(body, "");
      message.textContent = "正在准备发送内容…";
      const selected = range();
      const replaceCallId = previousCallId;
      try {
        const preview = await this.api(pinnedRoute, {
          preview: true,
          ...selected,
        });
        if (!visible()) return;
        renderPage(
          body,
          <>
            <p>
              使用{" "}
              {preview.provider === "qwen4-max"
                ? "Qwen4-Max"
                : "DeepSeek v4.1 Flash"}{" "}
              · 公有云
            </p>
            <p className="note">
              下面是本次实际发送的文字。常见手机号、身份证号和邮箱已遮盖；请检查姓名、单位内部信息等其他内容。若仍有敏感或未授权信息，请先关闭窗口并处理原资料。
            </p>
            <details open>
              <summary>本次发送内容</summary>
              <pre className="prose">{preview.text}</pre>
            </details>
            <label className="field">
              <span>
                <Checkbox
                  onChange={(event) => {
                    generate.disabled =
                      !event.target.checked || !preview.configured;
                  }}
                  id="ai-consent"
                />
                我已检查，以上内容可用于本次部门培训并发送至公有云模型
              </span>
            </label>
            {preview.configured ? (
              ""
            ) : (
              <Alert className="warning" variant="warning" role="status">
                模型还没配置好，请联系系统维护人员。
              </Alert>
            )}
            <Button id="ai-generate" disabled type="button">
              确认发送，{document ? "梳理重点" : "生成讲解"}
            </Button>
          </>,
        );
        const generate = body.querySelector("#ai-generate");

        generate.onclick = async () => {
          if (busy || !body.querySelector("#ai-consent").checked) return;
          busy = true;
          lock(true);
          generate.disabled = true;
          generate.textContent = "正在生成…";
          message.textContent =
            "正在生成，完成后会自动保存。可以先关闭窗口，稍后回来查看。";
          let elapsed = 0;
          const timer = setInterval(() => {
            elapsed += 5;
            if (visible())
              message.textContent = `模型还在处理，已等待 ${elapsed} 秒。完成后会自动保存，请勿重复发送。`;
          }, 5000);
          try {
            const result = await this.api(pinnedRoute, {
              ...selected,
              consent: true,
              fingerprint: preview.fingerprint,
              force,
              previousCallId: replaceCallId,
            });
            if (!visible()) return;
            const state = await this.api(
              pinnedRoute +
                (document ? `&${new URLSearchParams(selected)}` : ""),
            );
            if (!visible()) return;
            renderResult(
              state.result || result,
              state.stale,
              state.annotation,
              state.related,
            );
            renderPage(body, "");
            message.textContent =
              "整理好了，已自动保存。下次打开可以直接查看。";
          } catch (error) {
            if (visible()) {
              message.textContent = `${error.message} 已有的内容会保留。可以点击“重试本次生成”。`;
              generate.textContent = "重试本次生成";
              generate.disabled = !body.querySelector("#ai-consent").checked;
            }
          } finally {
            clearInterval(timer);
            busy = false;
            if (visible()) lock(false);
          }
        };
        message.textContent = "请检查内容后再发送。";
      } catch (error) {
        if (visible()) message.textContent = error.message;
      } finally {
        busy = false;
        if (visible()) lock(false);
      }
    };
    loadSaved();
  }
}
