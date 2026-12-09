import { useRef, useState } from "react";
import {
  ArrowRight,
  BookOpenText,
  Check,
  Clock,
  DownloadSimple,
  Lightbulb,
  PencilLine,
  Plus,
  Trash,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import "./merged-flow.css";

export function HomePage({
  course,
  state,
  doc,
  onRead,
  onNavigate,
  onPractice,
  onAdd,
}) {
  const records = state.records;
  const needsReview = records.some((r) => !r.correct || r.uncertain);
  const continuePractice =
    state.lastActivity === "practice" && !state.submitted;
  const recent = state.recentDocs
    .map((id) => course.docs.find((item) => item.id === id))
    .filter(Boolean)
    .slice(0, 2);
  return (
    <>
      <header className="page-header home-heading">
        <p className="eyebrow">{course.name}</p>
        <h1>今天，从这里接着学</h1>
        <p className="muted">不用重新找入口，接着上次的地方就好。</p>
      </header>
      <section className="continue-card">
        <span className="eyebrow">
          {continuePractice ? "上次的题还没提交" : "接着上次阅读"}
        </span>
        <h2>{continuePractice ? course.practice.title : doc.name}</h2>
        <p>
          {continuePractice
            ? "已选的答案还在，可以继续想一想。"
            : `${doc.subject} · 第 ${state.page + 1} 页`}
        </p>
        <div className="inline-actions">
          <button
            className="button"
            onClick={() =>
              continuePractice
                ? onNavigate("practice")
                : onRead(doc, state.page)
            }
          >
            {continuePractice ? "继续上次练习" : "继续阅读"}
            <ArrowRight size={17} />
          </button>
          <button className="text-button" onClick={() => onNavigate("library")}>
            换一份资料
          </button>
        </div>
      </section>
      <div className="home-actions">
        <button className="home-action" onClick={() => onPractice()}>
          <PencilLine size={23} />
          <strong>做一道题</strong>
          <span>随手练，提交后看解析</span>
          <ArrowRight size={17} />
        </button>
        <button className="home-action" onClick={() => onNavigate("review")}>
          <Clock size={23} />
          <strong>{needsReview ? "回顾没弄懂的题" : "错题与复习"}</strong>
          <span>
            {needsReview ? "答错或不确定的题放在一起" : "练习后，从这里回顾"}
          </span>
          <ArrowRight size={17} />
        </button>
        <button className="home-action" onClick={onAdd}>
          <Plus size={23} />
          <strong>添加资料</strong>
          <span>讲义、习题，一次选多份</span>
          <ArrowRight size={17} />
        </button>
      </div>
      <div className="section-title">
        <h2>{recent.length ? "最近在学" : "也可以从这些资料开始"}</h2>
        <button className="text-button" onClick={() => onNavigate("library")}>
          全部资料
          <ArrowRight size={15} />
        </button>
      </div>
      <div className="recent-materials">
        {(recent.length ? recent : course.docs.slice(0, 2)).map((item) => (
          <button
            key={item.id}
            className="recent-material"
            onClick={() => onRead(item, item.id === doc.id ? state.page : 0)}
          >
            <BookOpenText size={20} />
            <span>
              <strong>{item.name}</strong>
              <small>
                {item.subject} · {item.imported ? "本次添加" : "示例资料"}
              </small>
            </span>
            <ArrowRight size={16} />
          </button>
        ))}
      </div>
      <div className="home-foot">
        <span>
          {records.length
            ? `这版演示中已提交 ${records.length} 次练习`
            : "先读一小段，再用一道题检验理解。"}
        </span>
        <button className="text-button" onClick={() => onNavigate("progress")}>
          看看学习情况
          <ArrowRight size={15} />
        </button>
      </div>
    </>
  );
}

const accepted = /\.(pdf|txt|md|png|jpe?g|webp)$/i;
const guessKind = (name) =>
  /答案|解析/.test(name)
    ? "答案与解析"
    : /习题|试卷|测试|练习/.test(name)
      ? "习题与试卷"
      : "参考资料";
export function MaterialImport({ course, subject, onAdd, notify, pickerRef }) {
  const [queue, setQueue] = useState([]),
    [over, setOver] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState("");
  const pendingFiles = useRef([]);
  async function receive(files) {
    if (working) return;
    const chosen = Array.from(files).slice(0, 50),
      rejected = chosen.filter(
        (file) => !accepted.test(file.name) || file.size > 30 * 1024 * 1024,
      );
    const valid = chosen.filter(
      (file) => accepted.test(file.name) && file.size <= 30 * 1024 * 1024,
    );
    pendingFiles.current = valid;
    setError(
      rejected.length || files.length > 50
        ? "部分文件未加入：支持 PDF、文字和图片，每份不超过 30 MB，一次最多 50 份。"
        : "",
    );
    setQueue(
      valid.map((file, i) => ({
        id: i,
        name: file.name,
        size: file.size,
        subject,
        kind: guessKind(file.name),
      })),
    );
  }
  async function commit() {
    if (!queue.length || working) return;
    setWorking(true);
    setError("");
    try {
      const items = [];
      for (const item of queue) {
        const file = pendingFiles.current[item.id];
        const readable = /\.(txt|md)$/i.test(file.name);
        const text = readable
          ? (await file.slice(0, 100000).text()).trim()
          : "";
        const hash = await crypto.subtle.digest(
          "SHA-256",
          await file.arrayBuffer(),
        );
        const fingerprint = Array.from(new Uint8Array(hash), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join("");
        items.push({
          id: crypto.randomUUID(),
          fingerprint,
          name: item.name,
          subject: item.subject,
          kind: item.kind,
          imported: true,
          originalSize: item.size,
          readable: !!text,
          pages: [
            {
              title: item.name,
              chapter: `${item.subject} · 本次添加`,
              lead: readable
                ? item.size > 100000
                  ? "原型只预览前 100 KB 文字。"
                  : "本页显示你选择的文字内容。"
                : "这版原型展示添加与归类，PDF 和图片解析将在正式系统接入。",
              sections: text
                ? [{ title: "资料正文", text, ref: "imported-text" }]
                : [
                    {
                      title: "文件已加入演示资料库",
                      text: "这里还没有解析这份文件，不会将它标记为可练习的题目。你可以先体验科目归类和删除操作。",
                      ref: "imported-info",
                    },
                  ],
            },
          ],
        });
      }
      const result = onAdd(items);
      notify(
        `已加入 ${result.added} 份资料${result.skipped ? `，跳过 ${result.skipped} 份重复文件` : ""}。`,
      );
      setQueue([]);
      pendingFiles.current = [];
    } catch {
      setError("这次没能读取文件，文件仍在列表里，可以再试一次。");
    } finally {
      setWorking(false);
    }
  }
  return (
    <section className="import-area" aria-label="添加资料">
      <input
        ref={pickerRef}
        type="file"
        multiple
        accept=".pdf,.txt,.md,.png,.jpg,.jpeg,.webp"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          receive(e.target.files);
          e.target.value = "";
        }}
      />
      <div
        className={`file-drop ${over ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          receive(e.dataTransfer.files);
        }}
      >
        <UploadSimple size={25} />
        <div>
          <strong>把讲义、习题和答案一起拖进来</strong>
          <p>支持 PDF、文字和图片，一次可以选多份。</p>
        </div>
        <button
          className="button secondary small"
          onClick={() => pickerRef.current?.click()}
        >
          选择文件
        </button>
      </div>
      {error && (
        <p className="import-error" role="alert">
          {error}
        </p>
      )}
      {queue.length > 0 && (
        <div className="import-queue">
          <div className="section-title">
            <h2>放到「{course.name}」里</h2>
            <button
              className="text-button"
              disabled={working}
              onClick={() => {
                setQueue([]);
                pendingFiles.current = [];
              }}
            >
              取消添加
            </button>
          </div>
          <p className="muted">已按文件名初步分类，科目和用途可以直接修改。</p>
          {queue.map((item) => (
            <div className="import-item" key={item.id}>
              <span className="import-filename">
                {item.name}
                <small>{Math.max(1, Math.round(item.size / 1024))} KB</small>
              </span>
              <label>
                <span>科目</span>
                <select
                  disabled={working}
                  value={item.subject}
                  onChange={(e) =>
                    setQueue((prev) =>
                      prev.map((row) =>
                        row.id === item.id
                          ? { ...row, subject: e.target.value }
                          : row,
                      ),
                    )
                  }
                >
                  {course.subjects.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>用途</span>
                <select
                  disabled={working}
                  value={item.kind}
                  onChange={(e) =>
                    setQueue((prev) =>
                      prev.map((row) =>
                        row.id === item.id
                          ? { ...row, kind: e.target.value }
                          : row,
                      ),
                    )
                  }
                >
                  {["参考资料", "习题与试卷", "答案与解析"].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <button
                className="icon-button"
                aria-label={`移除待添加文件 ${item.name}`}
                disabled={working}
                onClick={() =>
                  setQueue((prev) => prev.filter((row) => row.id !== item.id))
                }
              >
                <X size={16} />
              </button>
            </div>
          ))}
          <div className="import-footer">
            <span>仅在此原型中保存，不上传文件。</span>
            <button className="button" disabled={working} onClick={commit}>
              {working ? "正在加入…" : `加入 ${queue.length} 份资料`}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function MaterialActions({
  item,
  onRead,
  onPractice,
  onDelete,
  canPractice,
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <div className="material-actions">
        <button className="button secondary small" onClick={() => onRead(item)}>
          {item.imported && !item.readable ? "查看文件信息" : "打开阅读"}
          <ArrowRight size={15} />
        </button>
        {canPractice && (
          <button className="text-button" onClick={() => onPractice()}>
            练一道题
          </button>
        )}
        {item.imported && (
          <button
            className="delete-link"
            aria-label={`删除资料 ${item.name}`}
            onClick={() => setConfirming(true)}
          >
            <Trash size={15} />
            删除
          </button>
        )}
      </div>
      {confirming && (
        <div className="inline-delete" role="alert">
          <p>删除「{item.name}」？已有笔记和练习记录会保留。</p>
          <div className="inline-actions">
            <button className="danger-small" onClick={() => onDelete(item)}>
              删除这份资料
            </button>
            <button
              className="text-button"
              onClick={() => setConfirming(false)}
            >
              保留
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function ReadingNotes({ value, onChange, onClose }) {
  return (
    <section className="reading-notes" aria-label="资料笔记">
      <div className="section-title">
        <h2>记下自己的理解</h2>
        <button className="icon-button" aria-label="收起笔记" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <label className="sr-only" htmlFor="reading-note">
        这份资料的笔记
      </label>
      <textarea
        id="reading-note"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="例如：判断前先找出题目里变化的条件。"
        rows={3}
      />
      <p className="muted">随写随存，笔记和这份资料放在一起。</p>
    </section>
  );
}

export function ReviewPage({ course, state, onPractice, onRead, onExample }) {
  const [filter, setFilter] = useState("all");
  const latest = state.records.at(-1);
  const rows = state.records
    .filter(
      (r) =>
        (!r.correct || r.uncertain) &&
        (filter !== "wrong" || !r.correct) &&
        (filter !== "uncertain" || r.uncertain),
    )
    .slice()
    .reverse();
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">{course.subjects[0]}</p>
        <h1>把没弄懂的，再过一遍</h1>
        <p className="muted">答错和不太确定的题，都会留在这里。</p>
      </header>
      <div className="filter-tabs" role="group" aria-label="复习筛选">
        {[
          ["all", "全部"],
          ["wrong", "答错的"],
          ["uncertain", "不太确定的"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={filter === id ? "selected" : ""}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {rows.length > 0 ? (
        <>
          <section className="review-intro">
            <Lightbulb size={22} />
            <div>
              <strong>
                {latest?.correct && !latest?.uncertain
                  ? "最近这题已经答对，可以回看之前的想法。"
                  : "先从这一个知识点开始。"}
              </strong>
              <p>这版原型只有一道示例题；复习会重新作答，提交后看答案。</p>
            </div>
            <button
              className="button small"
              onClick={() => onPractice(true, "review")}
            >
              再练一次
            </button>
          </section>
          <div className="review-entries">
            {rows.map((record) => (
              <article className="review-entry" key={record.id}>
                <div className="row-between">
                  <span className="pill">
                    {!record.correct ? "上次答错了" : "答对但不太确定"}
                  </span>
                  <span className="muted">{formatDate(record.at)}</span>
                </div>
                <h2>{course.practice.title}</h2>
                <p>{record.thought || "先找变化的原因，再作判断。"}</p>
                <div className="material-actions">
                  <button
                    className="button secondary small"
                    onClick={() => onPractice(true, "review")}
                  >
                    再做这道题
                  </button>
                  <button
                    className="text-button"
                    onClick={() => onRead(course.docs[0])}
                  >
                    回看相关讲义
                    <ArrowRight size={15} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      ) : (
        <section className="friendly-empty">
          <Check size={28} />
          <h2>
            {state.records.length
              ? "这类题暂时没有需要回顾的"
              : "做过的题，会从这里接着复习"}
          </h2>
          <p>你可以先做一道题，也可以放入一条示例错题，看看复习流程。</p>
          <div className="inline-actions">
            <button className="button" onClick={() => onPractice(true)}>
              去做一道题
            </button>
            {!state.records.length && (
              <button className="text-button" onClick={onExample}>
                体验一条示例错题
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}

export function ProgressPage({ course, state, onPractice, onReview, onRead }) {
  const [filter, setFilter] = useState("all");
  const records = state.records.filter(
    (r) => filter === "all" || r.mode === filter,
  );
  const correct = records.filter((r) => r.correct).length,
    uncertain = records.filter((r) => r.uncertain).length;
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">{course.name} · 演示记录</p>
        <h1>学到了哪里，一眼看清</h1>
        <p className="muted">先看需要加强的地方，再决定下一步。</p>
      </header>
      <div className="filter-tabs" role="group" aria-label="练习记录筛选">
        {[
          ["all", "全部练习"],
          ["quick", "随手练习"],
          ["review", "错题复习"],
          ["timed", "模拟考试"],
        ].map(([id, label]) => (
          <button
            key={id}
            className={filter === id ? "selected" : ""}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="learning-numbers">
        <div>
          <strong>{records.length}</strong>
          <span>已提交次数</span>
        </div>
        <div>
          <strong>
            {records.length
              ? `${Math.round((correct / records.length) * 100)}%`
              : "—"}
          </strong>
          <span>本次筛选的答对比例</span>
        </div>
        <div>
          <strong>{uncertain}</strong>
          <span>标记不太确定</span>
        </div>
      </div>
      {records.length ? (
        <>
          <section className="learning-next">
            <span className="eyebrow">下一步可以这样学</span>
            <h2>
              {correct < records.length || uncertain
                ? "把这个知识点再过一遍"
                : "这一题做顺了，回到资料继续学"}
            </h2>
            <p>
              {course.practice.title} · {course.subjects[0]}
            </p>
            <div className="inline-actions">
              <button className="button small" onClick={() => onPractice(true)}>
                练练这个知识点
              </button>
              <button
                className="text-button"
                onClick={() => onRead(course.docs[0])}
              >
                回看讲义
                <ArrowRight size={15} />
              </button>
              <button className="text-button" onClick={onReview}>
                查看错题
              </button>
            </div>
          </section>
          <section className="records-list">
            <h2>最近的练习</h2>
            {records
              .slice()
              .reverse()
              .map((r) => (
                <div className="record-row" key={r.id}>
                  <span>
                    <strong>
                      {r.correct ? "答对了" : "再想一想"}
                      {r.uncertain ? " · 不太确定" : ""}
                    </strong>
                    <small>
                      {r.mode === "review"
                        ? "错题复习"
                        : r.mode === "timed"
                          ? "模拟考试"
                          : "随手练习"}{" "}
                      · {formatDate(r.at)}
                    </small>
                  </span>
                  <span className="pill">一道示例题</span>
                </div>
              ))}
          </section>
        </>
      ) : (
        <section className="friendly-empty">
          <PencilLine size={27} />
          <h2>还没有这类练习记录</h2>
          <p>提交后，答题情况和复习入口会出现在这里。</p>
          <button
            className="button"
            onClick={() =>
              onPractice(true, filter === "all" ? "quick" : filter)
            }
          >
            去做一道题
          </button>
        </section>
      )}
      <p className="under-note">
        仅统计当前浏览器中的原型操作，同一题多次提交按多次练习显示。
      </p>
    </>
  );
}

export function SettingsPage({ course, state, onSave, notify, onExport }) {
  const [date, setDate] = useState(state.examDate || ""),
    [goal, setGoal] = useState(state.goal || "");
  return (
    <>
      <header className="page-header">
        <p className="eyebrow">{course.name}</p>
        <h1>考试设置与记录</h1>
        <p className="muted">日常学习直接开始，这些内容需要时再调整。</p>
      </header>
      <section className="settings-card">
        <h2>这次想怎样学？</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSave({ examDate: date, goal });
            notify("学习目标已保存。");
          }}
        >
          <label>
            学习目标
            <input
              maxLength={120}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如：先学完经济基础，再开始做整套题"
            />
          </label>
          <label>
            考试日期（选填）
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <button className="button small">保存目标</button>
        </form>
      </section>
      <section className="settings-card">
        <h2>带走这版演示记录</h2>
        <p>导出当前考试的演示笔记、对话和练习记录，方便查看。</p>
        <button className="button secondary small" onClick={onExport}>
          <DownloadSimple size={17} />
          导出演示记录
        </button>
        <p className="under-note">
          正式系统原有的完整备份与恢复功能，会放在这里；这版文件不是正式系统的备份。
        </p>
      </section>
    </>
  );
}

export function downloadDemo(course, state) {
  const url = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          { type: "desktop-prototype-records", exam: course.name, ...state },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    ),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${course.name}-演示记录.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const formatDate = (value) =>
  new Date(value).toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
  });
