import { FilePicker, ChoiceField } from "../components/antd.jsx";
import { trainingDialog } from "../components/training-dialog.jsx";
import { Alert, Button, Form, ProgressBar } from "../components/antd.jsx";
import { renderPage } from "../components/view.jsx";
const accept = ".pdf,.txt,.md,.png,.jpg,.jpeg,.webp";
const kinds = [
  ["auto", "自动判断"],
  ["guide", "参考资料"],
  ["paper", "习题或试卷"],
  ["answers", "答案与解析"],
];
const labels = {
  waiting: "等待保存",
  saving: "正在保存",
  queued: "等待整理",
  reading: "正在读内容",
  organizing: "正在整理题目",
  ready: "已整理好",
  review: "有几处需要确认",
  duplicate: "以前添加过",
  failed: "这份没读成功",
  rejected: "暂时不能添加",
  cancelled: "已停止",
};
const bytes = (n) =>
  n < 1024 * 1024
    ? `${Math.max(1, Math.round(n / 1024))} KB`
    : `${(n / 1024 / 1024).toFixed(1)} MB`;
const issue = (file) =>
  !/^.+\.(pdf|txt|md|png|jpe?g|webp)$/i.test(file.name)
    ? "暂不支持这种格式，可以先转成 PDF 或文字文件。"
    : !file.size
      ? "这份文件是空的。"
      : file.size > 30 * 1024 * 1024
        ? "超过 30 MB，请拆分后再添加。"
        : "";

export class BulkImport {
  constructor({
    api,
    modal,

    getCourse,
    getToken,
    documentDetail,
    startMaterial,
    refresh,
  }) {
    Object.assign(this, {
      api,
      modal,

      getCourse,
      getToken,
      documentDetail,
      startMaterial,
      refresh,
    });
    this.memory = new Map();
    this.cache = new Map();
    this.uploads = new Map();
    this.draft = null;
    this.current = null;
    this.polling = null;
    this.surface = null;
    this.pickerBusy = false;
    this.sendingFiles = new Map();
  }
  async open(files = [], defaultKind = "auto") {
    if (this.current) {
      this.current = null;
    }
    const selectedCourse = this.getCourse();
    let bootstrap;
    try {
      bootstrap = await this.api("bootstrap");
    } catch (error) {
      this.modal(
        <>
          <h2>暂时没有连上学习空间</h2>
          <p>{error.message}</p>
          <p>文件还没有添加，可以刷新页面后再试。</p>
        </>,
      );
      return;
    }
    const currentCourse = bootstrap.courses.find(
      (item) => item.id === selectedCourse,
    );
    this.draft = {
      defaultKind,
      course: selectedCourse,
      courseName: currentCourse?.subject || currentCourse?.name || "当前课程",
      files: [],
      version: "",
      message: "",
    };
    this.addFiles(files);
    this.picker();
  }
  addFiles(files) {
    if (!this.draft) return;
    for (const file of files) {
      if (this.draft.files.length >= 50) {
        this.draft.message = "一次最多添加 50 份资料，其余文件请下一次再添加。";
        break;
      }
      this.draft.files.push({
        file,
        kind: this.draft.defaultKind,
        error: issue(file),
      });
    }
  }
  bindDrop(element, onFiles) {
    if (!element) return;
    element.addEventListener("dragover", (event) => {
      if ([...event.dataTransfer.types].includes("Files")) {
        event.preventDefault();
        element.classList.add("drag-over");
      }
    });
    element.addEventListener("dragleave", (event) => {
      if (!element.contains(event.relatedTarget))
        element.classList.remove("drag-over");
    });
    element.addEventListener("drop", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      document
        .querySelectorAll(".drag-over")
        .forEach((el) => el.classList.remove("drag-over"));
      const items = [...(event.dataTransfer.items || [])];
      const folders = items.filter(
        (item) => item.webkitGetAsEntry?.()?.isDirectory,
      ).length;
      const files = items.length
        ? items
            .filter(
              (item) =>
                item.kind === "file" && !item.webkitGetAsEntry?.()?.isDirectory,
            )
            .map((item) => item.getAsFile())
            .filter(Boolean)
        : [...event.dataTransfer.files];
      await onFiles(files);
      if (folders && this.draft) {
        this.draft.message = "暂时请打开文件夹，把里面的文件拖进来。";
        this.picker();
      }
    });
  }
  picker() {
    const d = this.draft;
    if (!d) return;

    const valid = d.files.filter((f) => !f.error);
    this.modal(
      <section className="import-picker">
        <h2>添加学习资料</h2>
        <p className="subtle">
          资料将添加到当前课程 <strong>{d.courseName}</strong>
          。讲义、习题和答案可以一起添加。
        </p>
        <div className="import-drop" id="picker-drop">
          <strong>把文件拖到这里</strong>
          <p>也可以一次选择多份文件</p>
          <FilePicker
            id="source-file"
            aria-label="选择学习资料"
            accept={accept}
            multiple
            onFiles={(files) => {
              this.addFiles(files);
              this.picker();
            }}
          >
            <Button variant="secondary">选择学习资料</Button>
          </FilePicker>
          <p className="meta">
            支持 PDF、文字和图片；每份不超过 30 MB，一次最多 50 份。
          </p>
          <p className="meta">
            使用部门视觉模型识别时，添加即发送 PDF 页面和图片。
          </p>
        </div>
        {d.message ? (
          <Alert className="warning" variant="warning" role="status">
            {d.message}
          </Alert>
        ) : (
          ""
        )}
        <div id="import-file-list">
          {d.files.map((item, i) => (
            <div key={i} className="import-picker-row">
              <div>
                <strong>{item.file.name}</strong>
                <p className="meta">
                  {bytes(item.file.size)}
                  {item.error ? ` · ${item.error}` : ""}
                </p>
              </div>
              <label className="field">
                <span>这份资料的用途</span>
                <ChoiceField
                  data-file-kind={i}
                  aria-label="这份资料的用途"
                  onChange={(value) => {
                    item.kind = value;
                  }}
                  disabled={item.error}
                  defaultValue={item.kind}
                  options={kinds.map(([key, label]) => ({
                    value: key,
                    label: label,
                  }))}
                />
              </label>
              <Button
                className="link"
                data-remove-file={i}
                aria-label={`移除 ${item.file.name}`}
                type="button"
                variant="link"
              >
                移除
              </Button>
            </div>
          ))}
        </div>
        <details className="advanced-tools">
          <summary>补充年份或版本（选填）</summary>
          <label className="field">
            <span>资料版本</span>
            <Form.Control
              onInput={(event) => {
                d.version = event.target.value;
              }}
              id="source-version"
              placeholder="例如 2027 年版"
              defaultValue={d.version}
            />
          </label>
        </details>
        {d.files.some((f) => f.error) ? (
          <p className="note">不能添加的文件会跳过，其余文件可以继续。</p>
        ) : (
          ""
        )}
        <div className="actions import-footer">
          <Button
            onClick={() => this.begin()}
            id="begin-import"
            disabled={!(valid.length && !this.pickerBusy)}
            type="button"
          >
            {this.pickerBusy
              ? "正在准备…"
              : `添加并整理${valid.length ? `这 ${valid.length} 份资料` : ""}`}
          </Button>
        </div>
      </section>,
    );
    const body = document.querySelector("#dialog-body");

    body.querySelectorAll("[data-remove-file]").forEach(
      (el) =>
        (el.onclick = () => {
          d.files.splice(Number(el.dataset.removeFile), 1);
          this.picker();
        }),
    );
    this.bindDrop(body.querySelector("#picker-drop"), (files) => {
      this.addFiles(files);
      this.picker();
    });
  }
  async begin() {
    if (this.pickerBusy) return;
    const d = this.draft;
    const valid = d.files.filter((f) => !f.error);
    if (!valid.length) return;
    this.pickerBusy = true;
    this.picker();
    try {
      const batch = await this.api(
        `imports?course=${encodeURIComponent(d.course)}`,
        {
          files: valid.map((f) => ({
            name: f.file.name,
            bytes: f.file.size,
            kind: f.kind,
          })),
          version: d.version,
        },
      );
      const fileMap = new Map(batch.files.map((f, i) => [f.id, valid[i].file]));
      this.memory.set(batch.id, fileMap);
      this.cache.set(batch.id, batch);
      this.current = { id: batch.id, course: batch.course };
      this.result(batch);
      this.send(batch);
      this.poll();
    } catch (error) {
      d.message = error.message;
      this.pickerBusy = false;
      this.picker();
    } finally {
      this.pickerBusy = false;
    }
  }
  send(batch) {
    if (this.uploads.has(batch.id)) return;
    const refs = this.memory.get(batch.id);
    if (!refs) return;
    const task = (async () => {
      for (const f of batch.files) {
        const newest = this.cache.get(batch.id);
        const item = newest?.files.find((item) => item.id === f.id);
        if (
          newest?.stopped ||
          !["waiting", "failed"].includes(item?.status) ||
          item.document ||
          !refs.has(f.id)
        )
          continue;
        try {
          this.sendingFiles.set(batch.id, f.id);
          if (
            this.current?.id === batch.id &&
            trainingDialog.current.open &&
            document.querySelector("#import-result")
          )
            this.result(this.cache.get(batch.id));
          const response = await fetch(
            `/api/imports/${batch.id}/files/${f.id}?course=${encodeURIComponent(batch.course)}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/octet-stream",
                "X-Study-Token": this.getToken(),
              },
              body: refs.get(f.id),
            },
          );
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.error || "这份文件还没传完，请重试。");
          this.cache.set(batch.id, data);
          this.sendingFiles.delete(batch.id);
          refs.delete(f.id);
          if (
            this.current?.id === batch.id &&
            trainingDialog.current.open &&
            document.querySelector("#import-result")
          )
            this.result(data);
          this.paintSurface();
        } catch (error) {
          this.sendingFiles.delete(batch.id);
          try {
            await this.api(
              `imports/${batch.id}/action?course=${encodeURIComponent(batch.course)}`,
              { action: "uploadFailed", file: f.id },
            );
          } catch {}
          const cached = this.cache.get(batch.id);
          const failed = cached.files.find((item) => item.id === f.id);
          failed.localError = error.message;
          if (
            this.current?.id === batch.id &&
            trainingDialog.current.open &&
            document.querySelector("#import-result")
          )
            this.result(cached);
        }
      }
    })().finally(() => {
      this.uploads.delete(batch.id);
      this.poll();
    });
    this.uploads.set(batch.id, task);
  }
  kindControl(file, chosenKinds) {
    if (
      !file.document ||
      !["ready", "review", "duplicate", "failed", "cancelled"].includes(
        file.status,
      )
    )
      return "";
    return (
      <details className="import-kind">
        <summary>调整资料用途</summary>
        <label className="field">
          <span>这份资料是</span>
          <ChoiceField
            data-kind-for={file.id}
            defaultValue={chosenKinds.get(file.id) ?? file.kind}
            onChange={(value) => chosenKinds.set(file.id, value)}
            aria-label="这份资料是"
            options={kinds.map(([value, label]) => ({
              value: value,
              label: label,
            }))}
          />
        </label>
        <Button
          className="secondary"
          data-change-kind={file.id}
          type="button"
          variant="outline-primary"
        >
          按这个用途重新整理
        </Button>
      </details>
    );
  }
  result(batch) {
    batch = {
      ...batch,
      files: batch.files.map((f) =>
        this.sendingFiles.get(batch.id) === f.id && f.status === "waiting"
          ? { ...f, status: "saving" }
          : f,
      ),
    };
    const dialog = document.querySelector("#dialog");
    const sameView =
      document.querySelector("#import-result")?.dataset.batch === batch.id;
    const previousStates = new Map(
      sameView
        ? Array.from(dialog.querySelectorAll("[data-import-state]"), (row) => [
            row.dataset.fileId,
            row.dataset.importState,
          ])
        : [],
    );
    const savedScroll = dialog.querySelector("#dialog-body").scrollTop;
    const focused = document.activeElement;
    if (!sameView) this.selections = { pairs: new Map(), kinds: new Map() };
    const { pairs, kinds: chosenKinds } = this.selections;
    const focusedPair =
      focused?.closest("[data-answer-for]")?.dataset.answerFor;
    const c = batch.counts;
    this.modal(
      <div id="import-result" data-batch={batch.id}>
        <h2>
          {batch.finished
            ? batch.stopped
              ? "已停止后续整理"
              : c.failed
                ? "这次添加已结束"
                : "这批资料整理好了"
            : "正在添加学习资料"}
        </h2>
        <p className="subtle">
          添加到：{batch.courseName}。可以收起窗口，已保存的资料会继续整理。
        </p>
        <p role="status" aria-live="polite">
          已完成 {c.finished} / {c.total} 份 · {c.ready} 道题可以练习
          {c.held ? ` · ${c.held} 题待核对，核对后再练` : ""}
        </p>
        <ProgressBar
          max={c.total}
          aria-label="这批资料的整理进度"
          now={c.finished}
        />
        {c.duplicate ? (
          <p className="note">{c.duplicate} 份以前添加过，已保留原资料。</p>
        ) : (
          ""
        )}
        {c.failed ? (
          <Alert className="warning" variant="warning" role="status">
            {c.failed} 份没有完成，其余资料已保留。
          </Alert>
        ) : (
          ""
        )}
        <div className="import-results">
          {batch.files.map((f) => (
            <article
              key={f.id}
              className="import-result-row"
              data-file-id={f.id}
              data-import-state={f.status}
            >
              <div>
                <strong>{f.name}</strong>
                <p
                  className={`meta import-phase${previousStates.has(f.id) && previousStates.get(f.id) !== f.status ? " results-enter" : ""}`}
                >
                  <span className="import-state-icon" aria-hidden="true">
                    {["ready", "duplicate"].includes(f.status)
                      ? "✓"
                      : ["failed", "rejected", "review"].includes(f.status)
                        ? "!"
                        : f.status === "cancelled"
                          ? "–"
                          : "•"}
                  </span>
                  {f.localError || f.error || labels[f.status]}
                  {f.progress != null ? ` · ${f.progress}%` : ""}
                  {f.result?.questions
                    ? ` · ${f.result.ready} 题可练习，${f.result.held} 题待确认`
                    : ""}
                </p>
                {f.warning ? <p className="note">{f.warning}</p> : ""}
                {f.result?.issues?.map((issue, i) => (
                  <p key={issue.key || i} className="note">
                    {issue.reason}
                  </p>
                )) || ""}
              </div>
              <div className="actions">
                {f.document ? (
                  <Button
                    className="secondary"
                    data-open-import-document={f.document}
                    type="button"
                    variant="outline-primary"
                  >
                    查看资料
                  </Button>
                ) : (
                  ""
                )}
                {f.result?.ready ? (
                  <Button data-practice-import={f.document} type="button">
                    先练 5 题
                  </Button>
                ) : (
                  ""
                )}
                {["failed", "cancelled"].includes(f.status) && f.document ? (
                  <Button
                    className="secondary"
                    data-retry-file={f.id}
                    type="button"
                    variant="outline-primary"
                  >
                    重试这一份
                  </Button>
                ) : (
                  ""
                )}
                {!f.document &&
                ["waiting", "failed", "cancelled"].includes(f.status) ? (
                  <FilePicker
                    accept={accept}
                    onFiles={([file]) => reselect(f, file)}
                  >
                    <Button
                      variant="secondary"
                      aria-label={"重新选择 " + f.name}
                    >
                      重新选择这份文件
                    </Button>
                  </FilePicker>
                ) : (
                  ""
                )}
                {["waiting", "queued", "reading", "organizing"].includes(
                  f.status,
                ) ? (
                  <Button
                    className="link"
                    data-stop-file={f.id}
                    type="button"
                    variant="link"
                  >
                    停止这一份
                  </Button>
                ) : (
                  ""
                )}
              </div>
              {f.pairOptions?.length &&
              f.result?.held &&
              ["review", "ready", "duplicate"].includes(f.status) ? (
                <div className="import-pair">
                  <label className="field">
                    <span>这份习题对应哪个答案文件？</span>
                    <ChoiceField
                      data-answer-for={f.id}
                      defaultValue={
                        f.pairOptions.some((a) => a.id === pairs.get(f.id))
                          ? pairs.get(f.id)
                          : f.answerDocument || ""
                      }
                      onChange={(value) => pairs.set(f.id, value)}
                      aria-label="这份习题对应哪个答案文件？"
                      options={[
                        { value: "", label: "请选择对应的答案" },
                        ...f.pairOptions.map((a) => ({
                          value: a.id,
                          label: a.name + (a.suggested ? "（名称相符）" : ""),
                        })),
                      ]}
                    />
                  </label>
                  <Button
                    className="secondary"
                    data-pair-file={f.id}
                    type="button"
                    variant="outline-primary"
                  >
                    确认对应，重新整理
                  </Button>
                </div>
              ) : (
                ""
              )}
              {this.kindControl(f, chosenKinds)}
            </article>
          ))}
        </div>
        <div className="actions import-footer">
          {!batch.finished ? (
            <Button
              onClick={() => run("stop")}
              className="secondary"
              id="stop-import"
              type="button"
              variant="outline-primary"
            >
              停止后续整理
            </Button>
          ) : (
            ""
          )}
          {batch.files.some((f) => f.status === "failed" && f.document) ? (
            <Button
              onClick={() => run("retry")}
              className="secondary"
              id="retry-import"
              type="button"
              variant="outline-primary"
            >
              重试未完成文件
            </Button>
          ) : (
            ""
          )}
          <Button
            onClick={() => {
              this.current = null;
              trainingDialog.current.close();
              this.refresh(
                batch.files.some((file) => file.kind === "paper")
                  ? "questions"
                  : "sources",
              );
            }}
            id="collapse-import"
            type="button"
          >
            {batch.finished ? "完成并返回题库" : "收起，继续学习"}
          </Button>
        </div>
      </div>,
    );
    const body = document.querySelector("#dialog-body");
    body.scrollTop = sameView ? savedScroll : 0;
    const run = async (action, file = null, extra = {}) => {
      try {
        const result = await this.api(
          `imports/${batch.id}/action?course=${encodeURIComponent(batch.course)}`,
          { action, file, ...extra },
        );
        this.cache.set(batch.id, result);
        this.result(result);
        if (action === "retry") this.send(result);
        this.poll();
      } catch (error) {
        body.querySelector("[data-dialog-notice]").textContent = error.message;
      }
    };

    body
      .querySelectorAll("[data-stop-file]")
      .forEach((b) => (b.onclick = () => run("stop", b.dataset.stopFile)));
    body
      .querySelectorAll("[data-retry-file]")
      .forEach((b) => (b.onclick = () => run("retry", b.dataset.retryFile)));
    body.querySelectorAll("[data-pair-file]").forEach(
      (b) =>
        (b.onclick = () =>
          run("pair", b.dataset.pairFile, {
            answerDocument:
              pairs.get(b.dataset.pairFile) ??
              batch.files.find((f) => f.id === b.dataset.pairFile)
                .answerDocument,
          })),
    );
    body.querySelectorAll("[data-change-kind]").forEach(
      (b) =>
        (b.onclick = () =>
          run("kind", b.dataset.changeKind, {
            kind:
              chosenKinds.get(b.dataset.changeKind) ??
              batch.files.find((f) => f.id === b.dataset.changeKind).kind,
          })),
    );
    body.querySelectorAll("[data-open-import-document]").forEach(
      (b) =>
        (b.onclick = () => {
          this.current = null;
          this.documentDetail(b.dataset.openImportDocument, batch.course);
        }),
    );
    body.querySelectorAll("[data-practice-import]").forEach(
      (b) =>
        (b.onclick = () => {
          this.current = null;
          this.startMaterial(b.dataset.practiceImport, batch.course);
        }),
    );
    const reselect = async (item, file) => {
      if (!file || file.name !== item.name || file.size !== item.bytes) {
        body.querySelector("[data-dialog-notice]").textContent =
          "请选择同名、大小一致的原文件。其他文件可以另一次添加。";
        return;
      }
      if (!this.memory.has(batch.id)) this.memory.set(batch.id, new Map());
      this.memory.get(batch.id).set(item.id, file);
      await run("retry", item.id);
      this.send(this.cache.get(batch.id));
    };
    if (focusedPair)
      body
        .querySelector(
          "[data-answer-for=" + JSON.stringify(focusedPair) + "] input",
        )
        ?.focus();
  }
  async show(id, batchCourse) {
    try {
      const batch = await this.api(
        `imports/${id}?course=${encodeURIComponent(batchCourse)}`,
      );
      this.cache.set(id, batch);
      this.current = { id, course: batchCourse };
      this.result(batch);
      this.poll();
    } catch (error) {
      this.modal(
        <>
          <h2>暂时没能读到进度</h2>
          <p>{error.message}</p>
          <p>已经保存的资料会保留，可以稍后再打开添加记录。</p>
        </>,
      );
    }
  }
  async attach(container) {
    this.surface = container;
    const batches = await this.api(
      `imports?course=${encodeURIComponent(this.getCourse())}`,
    );
    for (const b of batches) this.cache.set(b.id, b);
    this.paintSurface();
    this.poll();
  }
  paintSurface() {
    if (!this.surface?.isConnected) return;
    const batches = [...this.cache.values()]
      .filter((b) => b.course === this.getCourse())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .filter((batch, index) => !batch.finished || index < 5);

    renderPage(
      this.surface,
      batches.length ? (
        <details
          className="import-history"
          open={batches.some((b) => !b.finished)}
        >
          <summary>最近添加的资料（{batches.length} 次）</summary>
          {batches.map((b) => (
            <div key={b.id} className="doc-row">
              <div>
                <strong>
                  {b.counts.total} 份资料 · {b.finished ? "已整理" : "正在整理"}
                </strong>
                <p className="meta">
                  已完成 {b.counts.finished} / {b.counts.total} 份 ·{" "}
                  {b.counts.ready} 题可练习
                  {b.counts.failed ? ` · ${b.counts.failed} 份未完成` : ""}
                </p>
              </div>
              <Button
                className="secondary"
                data-show-import={b.id}
                type="button"
                variant="outline-primary"
              >
                查看进度与结果
              </Button>
            </div>
          ))}
        </details>
      ) : (
        ""
      ),
    );
    this.surface
      .querySelectorAll("[data-show-import]")
      .forEach(
        (b) =>
          (b.onclick = () => this.show(b.dataset.showImport, this.getCourse())),
      );
  }
  poll() {
    if (this.polling) return;
    this.polling = setTimeout(async () => {
      this.polling = null;
      const targets = [...this.cache.values()].filter(
        (b) => !b.finished || this.current?.id === b.id,
      );
      let completedHere = null;
      for (const batch of targets) {
        try {
          const next = await this.api(
            `imports/${batch.id}?course=${encodeURIComponent(batch.course)}`,
          );
          if (this.cache.get(batch.id) !== batch) continue;
          this.cache.set(batch.id, next);
          if (
            !batch.finished &&
            next.finished &&
            batch.course === this.getCourse()
          )
            completedHere = next;
          if (
            this.current?.id === batch.id &&
            trainingDialog.current.open &&
            document.querySelector("#import-result")
          ) {
            if (!document.activeElement?.closest(".import-pair,.import-kind"))
              this.result(next);
          }
        } catch {
          /* Keep the last result visible; saved work can be resumed after reconnect. */
        }
      }
      this.paintSurface();
      if (
        completedHere &&
        this.surface?.isConnected &&
        !trainingDialog.current.open
      )
        this.refresh(
          completedHere.files.some((file) => file.kind === "paper")
            ? "questions"
            : "sources",
        );
      if (
        [...this.cache.values()].some((b) => !b.finished) ||
        this.uploads.size
      )
        this.poll();
    }, 1500);
  }
}
