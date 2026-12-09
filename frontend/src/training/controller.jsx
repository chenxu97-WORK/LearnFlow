import { Checkbox, Radio, Select } from "antd";
import { ChoiceField, FilePicker } from "../components/antd.jsx";
import { trainingDialog } from "../components/training-dialog.jsx";
import { PracticeResults } from "./practice-results.jsx";
import { Form, Button, Card, ProgressBar, Alert } from "../components/antd.jsx";
import { Segmented } from "antd";
import { createElement, useState } from "react";
import {
  renderComponent,
  renderNotice,
  renderPage,
} from "../components/view.jsx";
import { ReviewList, reviewReason } from "./review-list.jsx";
import { Bank } from "./question-bank.jsx";
import { BulkImport } from "./bulk-import.jsx";
import { DocumentQAView } from "./document-qa.js";
import { renderReader } from "./reader.jsx";
import { renderHome } from "./home.jsx";

const content = document.querySelector("#content");
const notice = document.querySelector("#notice");
const dialog = document.querySelector("#dialog");
const dialogBody = document.querySelector("#dialog-body");
let token = "";
let course = "";
let currentSession = null;
const sessionPositions = new Map();
let submitting = false;
let timer;

let routeVersion = 0;
let readingContext = null;
let practiceContext = null;

const date = (value) =>
  value
    ? new Date(value).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false,
      })
    : "待填写";
const percent = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");
const resultName = (value) =>
  ({
    correct: "正确",
    wrong: "答错",
    ungraded: "答案待确认",
    conflict: "答案记录待确认",
    abnormal: "这道题有疑问",
  })[value] || "尚未作答";
const header = (title, subtitle = "", actions = "") => (
  <div className="heading">
    <div>
      <h1>{title}</h1>
      <p className="subtle">{subtitle}</p>
    </div>
    <div className="actions">{actions}</div>
  </div>
);
const empty = (title, text) => (
  <div className="empty">
    <strong>{title}</strong>
    {text}
  </div>
);

async function api(route, data, { onProgress, ...options } = {}) {
  const url = new URL(`/api/${route}`, location.origin);
  if (!url.searchParams.has("course")) url.searchParams.set("course", course);
  const response = await fetch(url, {
    method: data === undefined ? "GET" : "POST",
    headers:
      data === undefined
        ? {}
        : { "Content-Type": "application/json", "X-Study-Token": token },
    body: data === undefined ? undefined : JSON.stringify(data),
    ...options,
  });
  if (
    onProgress &&
    response.ok &&
    response.headers.get("content-type")?.includes("application/x-ndjson")
  ) {
    let buffer = "";
    for await (const text of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      const lines = (buffer + text).split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "result") return event.answer;
        onProgress(event);
      }
    }
    throw new Error("回答流中断，问题已保留，请重试。");
  }
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "刚才的操作没有完成，请再试一次。");
  return result;
}
function flash(message, error = false) {
  const messageText =
    error && /Unexpected token|JSON|is not valid/.test(message)
      ? "这份题目文件读不出来，请检查格式后再试。"
      : message;
  const target = trainingDialog.current.open
    ? dialogBody.querySelector("[data-dialog-notice]")
    : notice;
  if (target) renderNotice(target, messageText, error ? "danger" : "success");
}
function showModal(children) {
  renderPage(
    dialogBody,
    <>
      <div data-dialog-notice role="status" aria-live="polite" />
      {children}
    </>,
  );
  const heading = dialogBody.querySelector("h2, h3");
  if (heading) heading.hidden = true;
  trainingDialog.current.show(heading?.textContent || "管理操作");
  dialogBody.scrollTop = 0;
}
const teacher = new DocumentQAView({
  api,
  onSource: (source) => {
    const target = `#document/${source.document}?page=${source.page}&quote=${encodeURIComponent(source.quote)}`;
    if (location.hash === target) render();
    else location.hash = target;
  },
});
function updateTeacherContext(practice = practiceContext) {
  teacher.setContext({
    course,
    courseName: courseLabel || "当前课程",
    reading: readingContext,
    practice,
  });
}
const trainingAIView = {
  async open(options) {
    try {
      const { TrainingAIView } = await import("./training-ai.jsx");
      new TrainingAIView({
        api,
        modal: showModal,

        onPractice: async (session, targetCourse) => {
          if (course !== targetCourse) {
            course = targetCourse;

            currentSession = null;
            await api("course/select", { id: course });
            fillCourses((await api("bootstrap")).courses);
          }
          trainingDialog.current.close();
          location.hash = `#session/${session.id}`;
        },
      }).open(options);
    } catch {
      flash("补充学习功能尚未加载，请保存练习后重新启动应用。", true);
    }
  },
};
async function importCourse(id) {
  if (course === id) return;
  course = id;

  currentSession = null;
  await api("course/select", { id });
  const bootstrap = await api("bootstrap");
  fillCourses(bootstrap.courses);
  location.hash = "#sources";
}
const bulkImport = new BulkImport({
  api,
  modal: showModal,

  getCourse: () => course,
  getToken: () => token,
  documentDetail: async (id, targetCourse) => {
    await importCourse(targetCourse);
    await documentDetail(id);
  },
  startMaterial: async (id, targetCourse) => {
    await importCourse(targetCourse);
    await startMaterial(id);
  },
  refresh: (preferred = "sources") => {
    if (location.hash.startsWith("#questions")) questions();
    else if (location.hash.startsWith("#sources")) sources();
    else location.hash = `#${preferred}`;
  },
});
bulkImport.bindDrop(content, (files) =>
  bulkImport.open(
    files,
    location.hash.startsWith("#questions") ? "paper" : "auto",
  ),
);
function download(format = "json") {
  window.open(
    `/api/export?course=${encodeURIComponent(course)}&format=${format}`,
    "_blank",
  );
}

let courseLabel = "";
function fillCourses(courses) {
  const options = courses.map((c) => ({
    value: c.id,
    label:
      c.id === "new-exam" && c.name === "新考试 · 科目待填写"
        ? c.subject || "新培训课程 · 主题待填写"
        : c.name,
  }));
  courseLabel = options.find((c) => c.value === course)?.label || "当前课程";
  renderComponent(
    document.querySelector("#course-picker"),
    <Select
      id="course"
      getPopupContainer={(trigger) => trigger.parentElement}
      aria-label="当前课程"
      options={options}
      value={course}
      onChange={async (id) => {
        if (trainingDialog.current.open) trainingDialog.current.close();
        course = id;
        fillCourses(courses);
        currentSession = null;
        await api("course/select", { id });
        location.hash = "#home";
        render();
      }}
    />,
  );
}
let homeVisited = false;
async function home() {
  const version = routeVersion;
  const h = await api("home");
  fillCourses(h.courses);
  const recentReading = (await api("documents"))
    .filter((doc) => doc.kind === "guide" && doc.lastReadPage)
    .sort((a, b) =>
      String(b.lastReadAt).localeCompare(String(a.lastReadAt)),
    )[0];
  const active = h.sessions.find((session) => session.status === "active");
  const firstStudy =
    !h.course.confirmed && h.counts.documents === 0 && h.counts.ready === 0;
  const needsQuestions = h.counts.documents > 0 && h.counts.ready === 0;
  let title = "今天先练一组题";
  let message = h.recommendation.count
    ? `建议练习 ${h.recommendation.count} 道题${h.recommendation.reviewCount ? `，其中 ${h.recommendation.reviewCount} 道用于回顾已学内容。` : "。"}`
    : "先从学习资料里添加一些题目吧。";
  let action = "开始今天的练习";
  let actionType = "practice";
  if (firstStudy) {
    title = "先把学习资料放进来";
    message = "讲义、教材或练习册都可以。添加后就能开始整理题目和学习进度。";
    action = "添加学习资料";
    actionType = "sources";
  } else if (active) {
    title = "上次的练习还没做完";
    const remaining = active.questions.filter(
      (question) => !active.drafts[question.id]?.answer,
    ).length;
    message = remaining
      ? `还有 ${remaining} 道题没做，可以接着完成。`
      : "题目都选好了，可以检查一下再交卷。";
    action = "继续上次练习";
    actionType = "resume";
  } else if (needsQuestions) {
    title = "看看资料里的题目";
    message = "确认题目内容和来源后，就能开始练习。";
    action = "查看测试题库";
    actionType = "questions";
  } else if (h.counts.ready === 0) {
    title = "准备好下一组练习";
    message = "添加一份学习资料，或到测试题库检查现有题目。";
    action = "查看学习资料";
    actionType = "sources";
  } else if (h.recommendation.count === 0) {
    message = "现有题目需要先检查内容，再开始练习。";
    action = "看看已有题目";
    actionType = "questions";
  }

  if (version !== routeVersion) return;
  const firstVisit = !homeVisited;
  homeVisited = true;
  renderHome(content, {
    firstVisit,
    subject: h.course.subject || "",
    title,
    message,
    action,
    actionType,
    active,
    recommendation: h.recommendation,
    counts: h.counts,
    report: h.report,
    completed: h.sessions.find((session) => session.status === "completed"),
    recentReading,
    warnings: h.warnings.filter((warning) => h.course.confirmed),
    onAction: () => {
      if (actionType === "sources") location.hash = "#sources";
      else if (actionType === "questions") location.hash = "#questions";
      else if (actionType === "resume") location.hash = `#session/${active.id}`;
      else launch("practice");
    },
    onCompleted: (sessionId) => {
      location.hash = `#session/${sessionId}`;
    },
  });
}
async function launch(mode, ids = []) {
  try {
    const session = await api("sessions", { mode, ids, count: 5 });
    location.hash = `#session/${session.id}`;
  } catch (error) {
    flash(error.message, true);
  }
}

let bankReturn = null;
async function questions() {
  const version = routeVersion;
  const params = new URLSearchParams(location.hash.split("?")[1]);
  let rows;
  try {
    rows = await api("questions/catalog");
  } catch {
    // Older running servers do not have the catalog endpoint yet. Keep the
    // entry usable through the original paginated question API while the
    // server is restarted.
    const first = await api("questions?page=1&pageSize=100");
    const pages = await Promise.all(
      Array.from(
        { length: Math.ceil(first.total / first.pageSize) - 1 },
        (_, index) => api(`questions?page=${index + 2}&pageSize=100`),
      ),
    );
    rows = [first, ...pages]
      .flatMap((page) => page.items)
      .map((q) => ({
        ...q,
        chapter: q.chapter || "未标注",
        topic: q.topic || q.concept || "未标注",
        type: q.questionType || "unspecified",
        documents: q.sourceFile ? [q.sourceFile] : [],
        ready: Boolean(q.complete && q.verified && q.answer),
      }));
  }
  const docs = await api("documents");
  if (version !== routeVersion) return;
  const restore =
    paintedRoute?.startsWith("session/") && bankReturn?.course === course
      ? bankReturn
      : null;
  renderComponent(
    content,
    createElement(Bank, {
      key: course + location.hash,
      rows,
      docs,
      restore,
      onRemember: (snapshot) => {
        bankReturn = { ...snapshot, course };
      },
      query: params.get("concept") || params.get("q") || "",
      upload: () => bulkImport.open([], "paper"),
      structured: importDialog,
      exam: examDialog,
      detail: documentDetail,
      paperPractice: startMaterial,
      practice: launch,
      classify: batchClassifyDialog,
    }),
  );
  bulkImport.attach(content.querySelector("#import-tasks"));
}

function batchClassifyDialog(title, rows) {
  const types = [
    ["", "保留当前题型"],
    ["single", "单选题"],
    ["multiple", "多选题"],
    ["indefinite", "不定项选择题"],
    ["judgment", "判断题"],
    ["unspecified", "待确认题型"],
  ];
  showModal(
    <section className="classify-setup">
      <h2>整理「{title}」</h2>
      <p>修改适用于这组 {rows.length} 道题，未填写的分类保留原值。</p>
      <Form
        onSubmit={async (event) => {
          event.preventDefault();
          const fields = Object.fromEntries(new FormData(event.target));
          try {
            const selectedType = fields.questionType;
            delete fields.questionType;
            const metadata = {
              ...(fields.chapter ? { chapter: fields.chapter } : {}),
              ...(fields.topic ? { topic: fields.topic } : {}),
            };
            await Promise.all([
              api("questions/classify", {
                ...metadata,
                ids: rows.map((q) => q.id),
              }),
              ...rows.map((q) =>
                selectedType
                  ? api(`questions/${q.id}/metadata`, {
                      chapter: metadata.chapter || q.chapter,
                      concept: metadata.topic || q.topic,
                      ability: q.ability || "概念辨析",
                      questionType: selectedType,
                    })
                  : Promise.resolve(),
              ),
            ]);
            trainingDialog.current.close();
            flash(`已更新 ${rows.length} 道题的分类`);
            await render();
          } catch (error) {
            flash(error.message, true);
          }
        }}
        id="classify-form"
      >
        <label className="field">
          <span>题型</span>
          <ChoiceField
            name="questionType"
            aria-label="题型"
            options={types.map(([value, label]) => ({
              value: value,
              label: label,
            }))}
          />
        </label>
        <label className="field">
          <span>章节</span>
          <Form.Control
            name="chapter"
            maxLength="120"
            placeholder="例如：第十章 政府预算"
          />
        </label>
        <label className="field">
          <span>专题</span>
          <Form.Control
            name="topic"
            maxLength="120"
            placeholder="例如：财政政策"
          />
        </label>
        <Button type="submit">保存整组分类</Button>
      </Form>
    </section>,
  );
}

function questionForm(initial = {}) {
  const options = initial.options?.length
    ? initial.options
    : [
        { key: "A", text: "" },
        { key: "B", text: "" },
        { key: "C", text: "" },
        { key: "D", text: "" },
      ];
  return (
    <>
      <label className="field">
        <span>题目内容</span>
        <Form.Control
          name="stem"
          required
          as="textarea"
          defaultValue={initial.stem || ""}
        />
      </label>
      <label className="field">
        <span>选项，每行一个，例如 A. 选项内容</span>
        <Form.Control
          name="options"
          required
          as="textarea"
          defaultValue={options.map((o) => `${o.key}. ${o.text}`).join("\n")}
        />
      </label>
      <label className="field">
        <span>正确答案</span>
        <Form.Control
          name="answer"
          required
          pattern="[A-Ha-h]+"
          defaultValue={initial.answer || ""}
        />
      </label>
      <label className="field">
        <span>知识点</span>
        <Form.Control
          name="concept"
          required
          defaultValue={initial.concept || ""}
        />
      </label>
      <label className="field">
        <span>题目来自哪里</span>
        <Form.Control
          name="source"
          required
          placeholder="例如：练习册第12页第3题"
          defaultValue={initial.source || ""}
        />
      </label>
      <label className="field">
        <span>每个选项为什么对或错</span>
        <Form.Control
          name="analysis"
          required
          as="textarea"
          defaultValue={initial.analysis || ""}
        />
      </label>
      <label className="field">
        <span>相关知识点说明</span>
        <Form.Control
          name="knowledge"
          required
          as="textarea"
          defaultValue={initial.knowledge || ""}
        />
      </label>
      <details className="advanced-tools">
        <summary>补充题目分类（选填）</summary>
        <label className="field">
          <span>这道题主要练什么</span>
          <ChoiceField
            name="ability"
            defaultValue={initial.ability}
            aria-label="这道题主要练什么"
            options={["概念辨析", "方向判断", "计算", "步骤运用"].map((a) => ({
              value: a,
              label: a,
            }))}
          />
        </label>
        <label className="field">
          <span>题目来源类型</span>
          <ChoiceField
            name="sourceType"
            defaultValue={initial.sourceType}
            aria-label="题目来源类型"
            options={[
              ["reference", "资料原题"],
              ["adapted", "根据原题改编"],
              ["original", "自己编写"],
            ].map(([value, label]) => ({ value: value, label: label }))}
          />
        </label>
      </details>
      <Button type="submit">加入练习</Button>
    </>
  );
}

function questionInput(form) {
  const data = Object.fromEntries(new FormData(form));
  data.options = data.options
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([A-H])[.．、]\s*(.+)$/i);
      if (!m) throw new Error("选项格式应为 A. 内容，每行一个");
      return { key: m[1].toUpperCase(), text: m[2] };
    });
  return data;
}
function authorDialog(initial = {}, verifyId = null) {
  showModal(
    <>
      <h2>{verifyId ? "对照资料确认答案" : "添加一道题"}</h2>
      <Form
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            const data = questionInput(event.target);
            if (initial.sourceFile) data.sourceFile = initial.sourceFile;
            if (initial.sourcePage) data.sourcePage = initial.sourcePage;
            await api(
              initial.candidateDocument
                ? `documents/${initial.candidateDocument}/candidate`
                : verifyId
                  ? `questions/${verifyId}/verify`
                  : "questions/import",
              initial.candidateDocument
                ? { key: initial.candidateKey, question: data }
                : verifyId
                  ? data
                  : { questions: [data] },
            );
            trainingDialog.current.close();
            flash("题目已保存");
            render();
          } catch (error) {
            flash(error.message, true);
          }
        }}
        id="author-form"
      >
        <label className="field">
          <span>题目类型</span>
          <ChoiceField
            name="questionType"
            defaultValue={initial.questionType}
            aria-label="题目类型"
            options={[
              { value: "single", label: "单选题" },
              { value: "multiple", label: "多选题" },
              { value: "indefinite", label: "不定项选择题" },
              { value: "judgment", label: "判断题" },
              { value: "unspecified", label: "按题目要求作答" },
            ]}
          />
        </label>
        <label className="field">
          <span>章节（选填）</span>
          <Form.Control name="chapter" defaultValue={initial.chapter || ""} />
        </label>
        {questionForm(initial)}
      </Form>
    </>,
  );
}
function importDialog() {
  showModal(
    <>
      <h2>导入整理好的题目</h2>
      <p className="subtle">
        一次粘贴最多 200 题，也可在题库批量上传习题或试卷文件。
      </p>
      <details>
        <summary>查看文件格式说明</summary>
        <p>
          每道题需包含
          stem、options、answer、concept、ability、analysis、knowledge、source。options
          为选项数组，每项包含 key 和 text。questionType 支持
          single（单选）、multiple（多选）、indefinite（不定项）、judgment（判断）。
        </p>
      </details>
      <Form
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            const parsed = JSON.parse(
              dialogBody.querySelector("#question-json").value,
            );
            const list = Array.isArray(parsed) ? parsed : parsed.questions;
            if (!Array.isArray(list)) throw new Error("请粘贴题目数组。");
            const defaults = Object.fromEntries(new FormData(event.target));
            const result = await api("questions/import", {
              questions: list.map((q) => ({
                ...defaults,
                ...q,
                collection: defaults.collection,
              })),
            });
            trainingDialog.current.close();
            flash(`已导入 ${result.count} 题`);
            render();
          } catch (error) {
            flash(error.message, true);
          }
        }}
        id="import-form"
      >
        <label className="field">
          <span>题集名称</span>
          <Form.Control
            name="collection"
            required
            maxLength="120"
            placeholder="例如：宏观经济第三章练习"
          />
        </label>
        <label className="field">
          <span>默认章节（选填）</span>
          <Form.Control name="chapter" maxLength="120" />
        </label>
        <label className="field">
          <span>默认专题（选填）</span>
          <Form.Control
            name="topic"
            maxLength="120"
            placeholder="例如：货币政策"
          />
        </label>
        <label className="field">
          <span>粘贴已整理好的题目内容</span>
          <Form.Control
            id="question-json"
            required
            as="textarea"
            defaultValue=""
          />
        </label>
        <Button type="submit">加入题目</Button>
      </Form>
    </>,
  );
}
function examDialog() {
  showModal(
    <section className="exam-setup">
      <h2>准备模拟考试</h2>
      <div className="exam-instructions">
        <h3>考试说明</h3>
        <ul>
          <li>系统会从当前课程已核对且有参考答案的题目中抽题。</li>
          <li>考试过程中可以暂存作答并切换题目，提交前可检查未作答题。</li>
          <li>
            到时会自动提交；主动提交后查看得分和解析，未完成的考试可以稍后继续。
          </li>
        </ul>
      </div>
      <Form
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            const data = Object.fromEntries(new FormData(event.target));
            const s = await api("sessions", {
              ...data,
              mode: "exam",
            });
            trainingDialog.current.close();
            location.hash = `#session/${s.id}`;
          } catch (error) {
            flash(error.message, true);
          }
        }}
        id="exam-form"
      >
        <div className="field-row">
          <label className="field">
            <span>题数</span>
            <Form.Control
              name="count"
              type="number"
              min="1"
              max="100"
              required
              defaultValue="10"
            />
          </label>
          <label className="field">
            <span>时长（分钟）</span>
            <Form.Control
              name="minutes"
              type="number"
              min="1"
              max="240"
              required
              defaultValue="30"
            />
          </label>
        </div>
        <Button type="submit">开始考试</Button>
      </Form>
    </section>,
  );
}

async function session(id) {
  clearInterval(timer);
  const version = routeVersion;
  const s = await api(`sessions/${id}`);
  if (version !== routeVersion) return;
  currentSession = s;
  const active = s.status === "active";
  const index = Math.min(
    sessionPositions.get(id) ??
      s.position ??
      Math.max(
        0,
        s.questions.findIndex((q) => !s.drafts[q.id]?.answer),
      ),
    s.questions.length - 1,
  );
  sessionPositions.set(id, index);
  practiceContext = {
    status: s.status,
    title: s.questions[index]?.concept || s.questions[index]?.id || "当前练习",
    session: s.id,
    question: s.questions[index]?.id,
  };
  updateTeacherContext();
  const mode =
    s.mode === "exam"
      ? "模拟考试"
      : s.mode === "review"
        ? "错题复习"
        : "每日练习";

  if (!active) {
    const source = s.sourceContext;
    renderPage(
      content,
      <PracticeResults
        session={s}
        formatDate={reviewDate}
        onReview={(ids) => launch("review", ids)}
        onVerify={(q) => authorDialog(q, q.id)}
        onExplain={(q) =>
          trainingAIView.open({
            route: "training/sessions/" + s.id + "/questions/" + q.id + "/ai",
            course: s.course,
          })
        }
        onReflect={async (question, errorReason) => {
          try {
            await api("sessions/" + s.id + "/reflection", {
              question,
              errorReason,
            });
            flash("这句提醒记下了。");
          } catch (error) {
            flash(error.message, true);
          }
        }}
        onHome={() => {
          location.hash = source ? "#questions" : "#home";
          if (source) documentDetail(source.document, source.section);
        }}
        onAnother={() =>
          source
            ? startMaterial(source.document, "quick", source.section)
            : launch("practice")
        }
      />,
    );
    return;
  }

  async function goToQuestion(position) {
    if (!(await saveDraft())) return;
    sessionPositions.set(id, position);
    await api("sessions/" + id + "/draft", { drafts: {}, position });
    await session(id);
  }
  const q = s.questions[index];
  const draft = s.drafts[q.id] || {};
  const answered = s.questions.filter(
    (item) => s.drafts[item.id]?.answer,
  ).length;
  const single = ["single", "judgment"].includes(q.questionType);
  const Option = single ? Radio : Checkbox;
  const controls = q.options.map((option) => (
    <Option
      key={option.key}
      className="option"
      name={q.id}
      value={option.key}
      {...(single
        ? {}
        : { defaultChecked: (draft.answer || "").includes(option.key) })}
    >
      <b>{option.key}</b>
      {option.text}
    </Option>
  ));
  const navigation = s.questions.map((item, n) => (
    <Button
      type="button"
      className={`question-step ${n === index ? "active" : ""} ${s.drafts[item.id]?.answer ? "answered" : ""}`}
      key={item.id}
      data-jump={n}
      onClick={() => goToQuestion(n)}
      aria-current={n === index ? "step" : "false"}
      aria-label={`第 ${n + 1} 题${s.drafts[item.id]?.answer ? "，已作答" : ""}`}
      variant="outline-primary"
    >
      {n + 1}
    </Button>
  ));
  renderPage(
    content,
    <>
      {header(
        s.sourceContext?.title
          ? `${s.sourceContext.title}${s.sourceContext.section ? ` · 第${s.sourceContext.section}套` : ""}`
          : mode,
        `${s.questions.length} 道题 · ${s.mode === "exam" ? "剩余时间" : "做完后可以查看答案和说明"}`,
        s.expiresAt ? <span className="timer" id="timer" /> : "",
      )}
      <div className="practice">
        <div className="question-progress">
          <span>
            第 {index + 1} 题 / 共 {s.questions.length} 题
          </span>
          <div className="question-progress-detail">
            <span>已答 {answered} 题</span>
            <ProgressBar
              max={s.questions.length}
              aria-label="本组答题进度"
              now={answered}
            />
          </div>
        </div>
        <div className="question-steps" aria-label="题目导航">
          {navigation}
        </div>
        <Form
          id="answer-form"
          onChange={saveDraft}
          onSubmit={(event) => event.preventDefault()}
        >
          <Card className="panel">
            <div className="question-topic">{q.concept || q.title || ""}</div>
            <h2>{q.stem}</h2>
            <div className="question-source">
              <span>题目来源</span>
              <p>{q.source || "题目来源待补充"}</p>
            </div>
            <p className="subtle">
              {["single", "judgment"].includes(q.questionType)
                ? "选择一个答案"
                : q.questionType === "indefinite"
                  ? "可选择一个或多个选项"
                  : q.questionType === "multiple"
                    ? "可选择多个选项"
                    : "按题目要求选择答案"}
            </p>
            <div className="options">
              {single ? (
                <Radio.Group name={q.id} defaultValue={draft.answer}>
                  {controls}
                </Radio.Group>
              ) : (
                controls
              )}
            </div>
            <Checkbox
              className="hesitant-toggle"
              name={`hesitant-${q.id}`}
              defaultChecked={draft.hesitant}
            >
              <strong>这题我不太确定</strong>
              <small>留作之后复习的线索</small>
            </Checkbox>
          </Card>
          <div className="practice-controls">
            <Button
              type="button"
              className="secondary"
              id="previous"
              onClick={() => goToQuestion(index - 1)}
              disabled={index === 0}
              variant="outline-primary"
            >
              上一题
            </Button>
            <span className="save-status" id="save-status" />
            {index < s.questions.length - 1 ? (
              <Button
                type="button"
                id="next"
                onClick={() => goToQuestion(index + 1)}
              >
                下一题
              </Button>
            ) : (
              <Button type="button" id="finish" onClick={() => submitSession()}>
                完成练习，看解析
              </Button>
            )}
          </div>
        </Form>
      </div>
    </>,
  );
  if (s.expiresAt) {
    const offset = Date.parse(s.serverTime) - Date.now();
    const tick = () => {
      const seconds = Math.max(
        0,
        Math.ceil((Date.parse(s.expiresAt) - Date.now() - offset) / 1000),
      );
      const el = document.querySelector("#timer");
      if (el)
        el.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
      if (seconds <= 0) {
        clearInterval(timer);
        submitSession(true);
      }
    };
    timer = setInterval(tick, 1000);
    tick();
  }
}
function drafts() {
  const form = document.querySelector("#answer-form");
  const data = new FormData(form);
  const q =
    currentSession.questions[sessionPositions.get(currentSession.id) || 0];
  return {
    ...currentSession.drafts,
    [q.id]: {
      answer: data.getAll(q.id).join(""),
      hesitant: data.has(`hesitant-${q.id}`),
      reason:
        data.get(`reason-${q.id}`) ??
        currentSession.drafts?.[q.id]?.reason ??
        "",
    },
  };
}
let draftQueue = Promise.resolve();
function saveDraft() {
  const saved = drafts();
  const savingSession = currentSession;
  const savingCourse = course;
  savingSession.drafts = saved;
  draftQueue = draftQueue
    .catch(() => {})
    .then(async () => {
      try {
        await api(
          `sessions/${savingSession.id}/draft?course=${encodeURIComponent(savingCourse)}`,
          {
            drafts: saved,
            position: sessionPositions.get(savingSession.id) || 0,
          },
        );
        const el = document.querySelector("#save-status");
        if (el) el.textContent = "已保存";
        return true;
      } catch (error) {
        flash(error.message, true);
        const el = document.querySelector("#save-status");
        if (el) el.textContent = "还没保存成功，请重新选择答案再试一次。";
        return false;
      }
    });
  return draftQueue;
}
async function submitSession(expired = false, confirmed = false) {
  if (submitting) return;
  if (!expired) currentSession.drafts = drafts();
  if (!expired && !confirmed) {
    const unanswered =
      currentSession.questions.length -
      currentSession.questions.filter(
        (q) => (currentSession.drafts[q.id]?.answer || "").length > 0,
      ).length;
    if (unanswered > 0) {
      showModal(
        <>
          <h2>还有 {unanswered} 道题没作答</h2>
          <p>可以回去继续做，也可以现在提交，之后查看已作答题目的说明。</p>
          <div className="actions">
            <Button
              onClick={() => trainingDialog.current.close()}
              id="return-to-questions"
              className="secondary"
              type="button"
              variant="outline-primary"
            >
              回去检查
            </Button>
            <Button
              onClick={() => {
                trainingDialog.current.close();
                submitSession(false, true);
              }}
              id="submit-unanswered"
              type="button"
            >
              提交这组题
            </Button>
          </div>
        </>,
      );

      return;
    }
  }
  try {
    submitting = true;
    document.querySelector("#finish")?.setAttribute("disabled", "");
    await draftQueue;
    const result = await api(
      `sessions/${currentSession.id}/submit`,
      expired ? {} : { drafts: drafts() },
    );
    clearInterval(timer);
    if (trainingDialog.current.open) trainingDialog.current.close();
    await session(result.id);
    flash(expired ? "时间到了，已帮你交卷。" : "答案和说明已经准备好了。");
  } catch (error) {
    flash(error.message, true);
    document.querySelector("#finish")?.removeAttribute("disabled");
  } finally {
    submitting = false;
  }
}

const reviewDate = (value) =>
  new Date(value).toLocaleDateString("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "short",
    day: "numeric",
    weekday: "short",
  });

async function review() {
  const version = routeVersion;
  const overview = await api("schedule?view=overview");
  if (version !== routeVersion) return;
  const rows = Array.isArray(overview) ? overview : overview?.rows;
  let drafts = overview?.drafts;
  if (Array.isArray(overview)) {
    const home = await api("home");
    drafts = home.sessions
      .filter((s) => s.mode === "review" && s.status === "active")
      .map((s) => ({
        id: s.id,
        batch: s.batch,
        total: s.questions.length,
        answered: s.questions.filter((q) => s.drafts?.[q.id]?.answer).length,
      }));
  }
  if (!Array.isArray(rows) || !Array.isArray(drafts))
    throw new Error("复习安排读取失败，请刷新页面重试。");
  if (version !== routeVersion) return;
  const due = rows.filter((r) => r.eligible && r.dueNow);
  const upcoming = rows
    .filter((r) => r.eligible && !r.dueNow)
    .sort((a, b) => a.due.localeCompare(b.due));
  const unavailable = rows.filter((r) => !r.eligible);
  const focus = new Set(
    (new URLSearchParams(location.hash.split("?")[1]).get("focus") || "")
      .split(",")
      .filter(Boolean),
  );
  const draft = drafts[0];
  const count = Math.min(5, due.length);
  let title, description, action;
  if (draft) {
    title = "继续上次的复习";
    description = `这组已答 ${draft.answered} / ${draft.total} 题，草稿已保存。`;
    action = (
      <Button
        className="button"
        href={`#session/${encodeURIComponent(draft.id)}`}
        as="a"
      >
        继续复习
      </Button>
    );
  } else if (due.length) {
    title = `今天有 ${due.length} 项到期复习`;
    description = `先练优先级最高的 ${count} 题。`;
    action = (
      <Button onClick={() => launch("review")} id="start-review" type="button">
        开始复习 · {count} 题
      </Button>
    );
  } else {
    title = "今天没有到期复习";
    description = upcoming.length
      ? "可以继续练新题，也可以从完整队列挑选考点提前复习。"
      : rows.length
        ? "现有复习项目暂时没有可练题目。"
        : "做完一组练习后，这里会出现适合回顾的内容。";
    action = (
      <Button
        className="button secondary"
        href="#questions"
        as="a"
        variant="outline-primary"
      >
        去题库练新题
      </Button>
    );
  }
  let preview = due
    .slice(0, count)
    .map((r) => ({ ...r, reason: reviewReason(r) }));
  if (draft) {
    preview = draft.preview;
    if (!preview) {
      const session = await api(`sessions/${draft.id}`);
      if (version !== routeVersion) return;
      preview = session.questions.slice(0, 5);
    }
  }
  const nextDate = upcoming.length ? reviewDate(upcoming[0].due) : "";
  const nextCount = nextDate
    ? upcoming.filter((r) => reviewDate(r.due) === nextDate).length
    : 0;
  const formats =
    overview.reviewExportFormats || (overview.reviewExport ? ["md"] : []);
  const exportAction = formats.length ? (
    <>
      <span>导出全部错题与不确定题</span>
      {formats.map((format) => (
        <Button
          key={format}
          className="button secondary"
          href={`/api/review/workbook?course=${encodeURIComponent(course)}&format=${format}`}
          download
          as="a"
          variant="outline-primary"
        >
          {format === "docx" ? "Word（.docx）" : "Markdown（.md）"}
        </Button>
      ))}
    </>
  ) : (
    ""
  );
  renderPage(
    content,
    <>
      {header("错题与复习", "", exportAction)}
      <Card className="panel review-task">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {action}
      </Card>

      {preview.length ? (
        <Card className="panel review-preview">
          <h2>{draft ? "这组复习" : "今天先练这些"}</h2>
          <ol>
            {preview.map((r) => (
              <li key={r.question || r.key}>
                <strong>{r.concept || r.title}</strong>
                <span className="meta">
                  {[r.ability, r.reason].filter(Boolean).join(" · ")}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        ""
      )}

      {drafts.length > 1 ? (
        <details className="panel review-queue">
          <summary>其他复习草稿（{drafts.length - 1}）</summary>
          {drafts.slice(1).map((d) => (
            <div key={d.id} className="review-line">
              <strong>
                {d.batch} · 已答 {d.answered} / {d.total} 题
              </strong>
              <Button
                className="button secondary"
                href={`#session/${encodeURIComponent(d.id)}`}
                as="a"
                variant="outline-primary"
              >
                继续这组
              </Button>
            </div>
          ))}
        </details>
      ) : (
        ""
      )}

      {nextDate ? (
        <p className="subtle">
          下次建议复习：{nextDate} · 当天 {nextCount} 项
        </p>
      ) : (
        ""
      )}

      <div id="review-list" />
      <div id="unavailable-review-list" />

      <details className="advanced-tools">
        <summary>为什么推荐这些题？</summary>
        <p className="subtle">
          按考点和题型分别安排。到期后优先练连续答错的内容，其次是上次答错和答对但不确定的内容。
        </p>
      </details>
    </>,
  );

  for (const [id, title, items] of [
    ["review-list", "查看全部可练项目", [...due, ...upcoming]],
    ["unavailable-review-list", "暂不可练", unavailable],
  ]) {
    if (items.length)
      renderComponent(
        content.querySelector("#" + id),
        createElement(ReviewList, {
          title,
          rows: items,
          focus,
          launch,
          formatDate: reviewDate,
        }),
      );
  }
}

function LearningAIReport({ initial, hasAttempts, onUpdate }) {
  const [state, setState] = useState(initial ?? { result: null, stale: false });
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  const { result, stale } = state;

  async function update() {
    setUpdating(true);
    setError("");
    try {
      setState({ result: await onUpdate(), stale: false });
    } catch (error) {
      setError(error.message);
    } finally {
      setUpdating(false);
    }
  }

  return (
    <Card className="panel learning-ai-report">
      <div className="report-section-heading">
        <h2>AI 学习报告</h2>
        <Button type="button" disabled={!hasAttempts || !initial} loading={updating} onClick={update}>
          {result ? "更新报告" : "生成报告"}
        </Button>
      </div>
      <p className="subtle">
        {!initial
          ? "请重启本地学习服务以启用报告。"
          : hasAttempts
            ? "点击后会将当前筛选范围内的作答统计摘要发送给 AI。"
            : "当前范围暂无有效作答记录。"}
      </p>
      {error && <Alert variant="danger" role="alert">{error}</Alert>}
      <div aria-live="polite" aria-busy={updating}>
        {result && (
          <>
            <p className="subtle">
              生成于 {date(result.createdAt)}
              {stale && " · 已有可更新的数据"}
            </p>
            <p>{result.summary}</p>
            {[
              ["学习进展", result.strengths],
              ["继续巩固", result.focus],
            ].map(([title, items]) => items.length > 0 && (
              <section key={title}>
                <h3>{title}</h3>
                <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
              </section>
            ))}
            <h3>下一步</h3>
            <p>{result.nextStep}</p>
          </>
        )}
      </div>
    </Card>
  );
}

async function report() {
  const version = routeVersion;
  const params = new URLSearchParams(location.hash.split("?")[1]);
  const mode = ["practice", "review", "exam"].includes(params.get("mode"))
    ? params.get("mode")
    : "all";
  const period = ["7", "30"].includes(params.get("period"))
    ? params.get("period")
    : "all";
  const query = new URLSearchParams({ mode, period });
  const r = await api(`report?${query}`);
  if (version !== routeVersion) return;
  if (r.period !== period || !Number.isInteger(r.uniqueQuestions)) {
    renderPage(
      content,
      header(
        "学习情况",
        "请重新运行「启动学习.ps1」更新本地服务，再刷新页面查看统计。",
      ),
    );
    return;
  }
  const trendScope =
    period === "all" ? "最近 30 个练习日" : `近 ${period} 个自然日`;
  const overview = (
    <Card className="panel report-overview">
      <div className="report-summary-layout">
        <div>
          <span className="report-eyebrow">
            {period === "all" ? "累计学习" : r.start + " 至 " + r.end}
          </span>
          <h2>有效作答 {r.total} 次</h2>
          <p>
            涉及 {r.uniqueQuestions} 道原题，重复练习合并计题。
            {r.total < 3 ? "本期记录较少，暂不足以判断趋势。" : ""}
          </p>
        </div>
        <div className="report-overview-stats">
          <div>
            <strong>{r.correct}</strong>
            <span>答对次数</span>
          </div>
          <div>
            <strong>{r.total ? percent(r.correct, r.total) : "—"}</strong>
            <span>正确率</span>
          </div>
          <div>
            <strong>{r.hesitantCorrect}</strong>
            <span>答对但不确定</span>
          </div>
          <div>
            <strong>{r.hesitantWrong}</strong>
            <span>答错且不确定</span>
          </div>
        </div>
      </div>
    </Card>
  );
  const trendMarkup = r.trend.length ? (
    <Card className="panel report-trend">
      <div className="report-section-heading">
        <div>
          <span className="report-eyebrow">{trendScope}</span>
          <h2>练习节奏</h2>
        </div>
        <p>每天完成与答对的题目</p>
      </div>
      <div
        id="report-trend"
        aria-label={`${trendScope}作答次数和答对次数趋势`}
      />
    </Card>
  ) : (
    ""
  );
  renderPage(
    content,
    <>
      {header("学习情况", "查看学习表现，并按需生成 AI 学习报告。")}
      <div className="report-filters">
        <div>
          <label htmlFor="report-period">统计时间</label>
          <ChoiceField
            onChange={(value) => {
              query.set("period", value);
              location.hash = "#report?" + query;
            }}
            id="report-period"
            defaultValue={period}
            options={[
              ["all", "全部时间"],
              ["7", "近 7 天"],
              ["30", "近 30 天"],
            ].map(([v, label]) => ({ value: v, label: label }))}
          />
        </div>
        <div>
          <label htmlFor="report-mode">练习模式</label>
          <ChoiceField
            onChange={(value) => {
              query.set("mode", value);
              location.hash = "#report?" + query;
            }}
            id="report-mode"
            defaultValue={mode}
            options={[
              ["all", "所有练习"],
              ["practice", "日常练习"],
              ["review", "错题复习"],
              ["exam", "模拟考试"],
            ].map(([value, label]) => ({ value: value, label: label }))}
          />
        </div>
      </div>

      {overview}

      {trendMarkup}
      <LearningAIReport
        initial={r.ai}
        hasAttempts={r.total > 0}
        onUpdate={() => api("report/ai", { mode, period })}
      />
    </>,
  );
  if (r.trend.length) {
    const chartTarget = content.querySelector("#report-trend");
    import("./report-chart.jsx")
      .then(({ renderReportTrend }) => {
        if (chartTarget.isConnected) renderReportTrend(chartTarget, r.trend);
      })
      .catch(() => {
        if (chartTarget.isConnected)
          chartTarget.textContent = "图表加载失败，请刷新后重试。";
      });
  }
}

const libraryStates = new Map();
const sourceGroups = [
  ["all", "全部资料"],
  ["guide", "读讲义"],
  ["paper", "做题集"],
  ["answers", "答案与解析"],
];
function pdfLink(d, page = null) {
  return `/api/documents/${d.id}/file?course=${encodeURIComponent(course)}&view=1${page ? `#page=${page}` : ""}`;
}
function sourceRow(d, failures) {
  const p = d.progress;
  const status = p.total
    ? `已练 ${p.completed} / ${p.total} 题`
    : d.status !== "extracted"
      ? "等待整理"
      : d.kind === "guide"
        ? "可阅读"
        : "已整理";
  const notes = [
    p.active && `草稿已答 ${p.active.answered} / ${p.active.total} 题`,
    p.held > 0 && `${p.held} 题待核对`,
    d.kind === "guide" && d.lastReadPage && `上次读到第 ${d.lastReadPage} 页`,
    d.hasNotes && "有笔记",
  ].filter(Boolean);
  const openMaterial = () => {
    if (d.kind === "guide") location.hash = "#document/" + d.id;
    else documentDetail(d.id);
  };
  const actions = [];
  if (failures.has(d.id))
    actions.push(
      <Button
        className="secondary"
        key="error"
        data-read-error={d.id}
        onClick={() =>
          showModal(
            <>
              <h2>资料读取失败</h2>
              <p>{failures.get(d.id).error}</p>
            </>,
          )
        }
        type="button"
        variant="outline-primary"
      >
        查看原因
      </Button>,
    );
  if (d.isPaper)
    actions.push(
      <Button
        className="secondary"
        key="open"
        data-document={d.id}
        onClick={openMaterial}
        type="button"
        variant="outline-primary"
      >
        进入题组
      </Button>,
    );
  else if (d.kind === "guide")
    actions.push(
      <Button
        className="button secondary"
        key="read"
        href={`#document/${encodeURIComponent(d.id)}`}
        as="a"
        variant="outline-primary"
      >
        阅读讲义
      </Button>,
    );
  else if (p.active)
    actions.push(
      <Button
        key="resume"
        data-source-resume={d.id}
        onClick={() => startMaterial(d.id, "resume")}
        type="button"
      >
        继续上次
      </Button>,
    );
  else if (p.ready)
    actions.push(
      <Button
        className="secondary"
        key="start"
        data-source-start={d.id}
        onClick={() => startMaterial(d.id)}
        type="button"
        variant="outline-primary"
      >
        先练 5 题
      </Button>,
    );
  return (
    <tr key={d.id} data-material={d.id}>
      <td>
        <Button
          className="link source-title"
          key="open"
          data-document={d.id}
          onClick={openMaterial}
          type="button"
          variant="link"
        >
          {d.title}
        </Button>
      </td>
      <td className="source-progress">
        {status}
        {notes.length ? <div className="meta">{notes.join(" · ")}</div> : ""}
      </td>
      <td>
        <div className="actions">{actions}</div>
      </td>
    </tr>
  );
}
function sourceTable(documents, failures, label = "学习资料") {
  const groups = new Map();
  for (const doc of documents) {
    if (!groups.has(doc.label)) groups.set(doc.label, []);
    groups.get(doc.label).push(doc);
  }
  const bodies = Array.from(groups, ([category, items]) => {
    const heading =
      groups.size > 1 ? (
        <tr>
          <th className="source-group" scope="rowgroup" colSpan="3">
            {category}
            <span>{items.length} 份</span>
          </th>
        </tr>
      ) : (
        ""
      );
    return (
      <tbody key={category}>
        {heading}
        {items.map((doc) => sourceRow(doc, failures))}
      </tbody>
    );
  });
  return (
    <div className="table-wrap">
      <table className="source-ledger" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">资料名称</th>
            <th scope="col">学习状态</th>
            <th scope="col">操作</th>
          </tr>
        </thead>
        {bodies}
      </table>
    </div>
  );
}
async function openDocumentQA(
  doc,
  onBack,
  availableGuides = null,
  initialQuestion = "",
  options = {},
) {
  const targetCourse = course;
  try {
    const guides =
      availableGuides ||
      (
        await api(`documents?course=${encodeURIComponent(targetCourse)}`)
      ).filter((item) => item.kind === "guide");
    if (course !== targetCourse) return;
    const selectedDoc = Array.isArray(doc) ? doc[0] : doc;
    updateTeacherContext();
    await teacher.open({
      course: targetCourse,
      resources: guides.map((item) => ({
        id: item.id,
        name: item.title || item.name,
        pageCount: item.pageCount,
        lastReadPage: item.lastReadPage,
      })),
      ...(selectedDoc?.id ? { scope: selectedDoc.id } : {}),
      initialQuestion,
      ...options,
    });
  } catch (error) {
    flash(error.message, true);
  }
}
document.querySelector("#qa-launcher").onclick = () => ask();
async function ask() {
  await openDocumentQA(null, null, null, "", {
    ...(readingContext ? { reference: readingContext } : {}),
  });
}
async function startMaterial(id, strategy = "quick", section = "", key = "") {
  try {
    const s = await api(`documents/${id}/practice`, { strategy, section, key });
    trainingDialog.current.close();
    location.hash = `#session/${s.id}`;
  } catch (error) {
    flash(error.message, true);
  }
}
async function sources() {
  const owner = course;
  const version = routeVersion;
  const [docs, jobs] = await Promise.all([api("documents"), api("jobs")]);
  if (
    course !== owner ||
    version !== routeVersion ||
    !location.hash.startsWith("#sources")
  )
    return;
  const state = libraryStates.get(owner) || {
    kind: "all",
    keyword: "",
    query: "",
    scroll: 0,
    hits: null,
  };
  libraryStates.set(owner, state);
  const latestJobs = new Map();
  for (const job of jobs) {
    const previous = latestJobs.get(job.document);
    if (!previous || previous.createdAt < job.createdAt)
      latestJobs.set(job.document, job);
  }
  const failures = new Map(
    [...latestJobs].filter(([, job]) => job.status === "failed"),
  );
  const recent = docs
    .filter((doc) => doc.kind === "guide" && doc.lastReadPage && doc.lastReadAt)
    .sort((a, b) => b.lastReadAt.localeCompare(a.lastReadAt))[0];
  const resume = recent ? (
    <Card className="panel library-resume">
      <div>
        <span className="meta">继续阅读</span>
        <h2>{recent.title}</h2>
      </div>
      <Button
        className="button"
        href={`#document/${encodeURIComponent(recent.id)}?page=${Number(recent.lastReadPage)}`}
        as="a"
      >
        继续读第 {Number(recent.lastReadPage)} 页
      </Button>
    </Card>
  ) : (
    ""
  );
  renderPage(
    content,
    <>
      {header(
        "我的资料",
        `${docs.length} 份资料`,
        <Button
          onClick={() => bulkImport.open()}
          id="choose-import-files"
          type="button"
        >
          选择文件
        </Button>,
      )}
      {resume}

      <div id="source-drop">
        {docs.length ? (
          ""
        ) : (
          <div className="import-drop source-drop">
            <strong>拖入第一份学习资料</strong>
            <p className="meta">支持 PDF、文字和图片，可一次添加多份。</p>
          </div>
        )}
        <div id="import-tasks" />
        <div className="source-tools">
          <div className="source-tabs" />
          <label className="field">
            <span>按名称或章节筛选</span>
            <Form.Control
              onInput={(event) => {
                state.keyword = event.target.value;
                paint();
              }}
              id="material-filter"
              type="search"
              placeholder="例如：第 7 章、复习讲义"
              defaultValue={state.keyword}
            />
          </label>
        </div>
        <Form
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const submit = form.querySelector("button");
            const query = form.querySelector("input").value.trim();
            if (!query || submit.disabled) return;
            submit.disabled = true;
            submit.textContent = "正在查找…";
            try {
              const results = await api(
                `documents/search?scope=references&q=${encodeURIComponent(query)}`,
              );
              if (!form.isConnected) return;
              state.hits = { query, results };
              paintHits();
            } catch (error) {
              if (form.isConnected) flash(error.message, true);
            } finally {
              if (form.isConnected) {
                submit.disabled = false;
                submit.textContent = "查资料内容";
              }
            }
          }}
          className="filters source-search"
          id="source-search"
        >
          <label className="field">
            <span>在资料原文里查找知识点</span>
            <Form.Control
              onInput={(e) => {
                state.query = e.target.value;
              }}
              id="source-keyword"
              placeholder="例如：边际成本、供求关系"
              required
              defaultValue={state.query}
            />
          </label>
          <Button type="submit">查资料内容</Button>
        </Form>
        <div id="library-hits" />
        <div id="material-groups" />
      </div>
      <section>
        {jobs
          .filter(
            (j) =>
              (j.status === "running" || j.status === "failed") &&
              !jobs.some(
                (next) =>
                  next.document === j.document && next.createdAt > j.createdAt,
              ),
          )
          .slice(0, 4)
          .map((j) => (
            <p key={j.id} className="job">
              {j.status === "running"
                ? `正在读取资料 ${j.progress}%`
                : `这份资料没读成功：${j.error}`}
            </p>
          ))}
      </section>
    </>,
  );

  bulkImport.bindDrop(document.querySelector("#source-drop"), (files) =>
    bulkImport.open(files),
  );
  bulkImport.attach(document.querySelector("#import-tasks"));
  const tabs = content.querySelector(".source-tabs");
  const filterInput = content.querySelector("#material-filter");
  const paintTabs = () =>
    renderComponent(
      tabs,
      createElement(Segmented, {
        "aria-label": "资料任务",
        value: state.kind,
        options: sourceGroups.map(([value, label]) => ({
          value,
          label: createElement("span", { "data-source-kind": value }, label),
        })),
        onChange: (value) => {
          state.kind = value;
          paintTabs();
          paint(true);
        },
      }),
    );
  const paint = (animateRows = false) => {
    const needle = state.keyword.replace(/\s/g, "").toLowerCase();
    const chapter = needle.match(/^(?:第)?(\d+)(?:章)?$/);
    const filtered = docs.filter(
      (d) =>
        (state.kind === "all" ||
          (state.kind === "paper" ? d.isPaper : d.kind === state.kind)) &&
        (!needle ||
          [d.title, d.name]
            .join("")
            .replace(/\s/g, "")
            .toLowerCase()
            .includes(needle) ||
          (chapter &&
            d.chapterStart &&
            Number(chapter[1]) >= d.chapterStart &&
            Number(chapter[1]) <= d.chapterEnd)),
    );
    const visible = filtered.filter((d) => d.kind !== "support");
    const supports = filtered.filter((d) => d.kind === "support");
    const library = visible.length ? sourceTable(visible, failures) : "";
    const supportLibrary = supports.length ? (
      <details className="support-library">
        <summary>文字备份与核对图片（{supports.length} 份）</summary>
        {sourceTable(supports, failures, "文字备份与核对图片")}
      </details>
    ) : (
      ""
    );
    const noResults =
      visible.length || supports.length
        ? ""
        : empty(
            "还没找到这份资料",
            "换个名称或章节试试，也可以添加新的学习资料。",
          );
    renderPage(
      document.querySelector("#material-groups"),
      <>
        {needle || state.kind !== "all" ? (
          <div className="material-match-count">
            <span role="status">匹配 {filtered.length} 份资料</span>
            <Button
              onClick={() => {
                state.keyword = "";
                state.kind = "all";
                filterInput.value = "";
                paintTabs();
                paint();
                filterInput.focus();
              }}
              className="link"
              id="reset-material-filter"
              type="button"
              variant="link"
            >
              清除筛选
            </Button>
          </div>
        ) : (
          ""
        )}
        {library}

        {supportLibrary}

        {noResults}
      </>,
    );
    if (animateRows) {
      content
        .querySelectorAll("#material-groups tbody")
        .forEach((body) => body.classList.add("results-enter"));
    }
  };
  paintTabs();
  paint();
  const library = content.querySelector("#source-drop");
  const rememberPosition = (event) => {
    state.scroll = window.scrollY;
    state.returnHref = event.target.closest("a")?.getAttribute("href");
    state.returnId = event.target.closest("[data-material]")?.dataset.material;
  };
  content
    .querySelector(".library-resume a")
    ?.addEventListener("click", rememberPosition);
  library.addEventListener("click", (event) => {
    if (event.target.closest("a, [data-document]")) rememberPosition(event);
  });

  const hitsTarget = content.querySelector("#library-hits");
  const paintHits = () => {
    if (!state.hits) {
      renderPage(hitsTarget, "");
      return;
    }
    const { query, results } = state.hits;
    const hits = results.map((r) => {
      const guide = docs.some((d) => d.id === r.document && d.kind === "guide");
      const jump = guide ? (
        <Button
          className="button secondary"
          data-search-hit
          href={`#document/${encodeURIComponent(r.document)}?page=${Number(r.page)}&quote=${encodeURIComponent(query)}`}
          as="a"
          variant="outline-primary"
        >
          阅读第 {Number(r.page)} 页
        </Button>
      ) : (
        ""
      );
      return (
        <div key={r.document + ":" + r.page} className="library-hit">
          <div>
            <strong>
              {r.name} · 第 {r.page} 页
            </strong>
            <p className="prose">{r.excerpt}</p>
          </div>
          {jump}
        </div>
      );
    });
    renderPage(
      hitsTarget,
      <Card className="panel">
        <div className="library-hit-heading">
          <h2>
            “{query}” · {results.length} 条原文
          </h2>
          <Button
            onClick={() => {
              state.hits = null;
              paintHits();
              content.querySelector("#source-keyword").focus();
            }}
            className="link"
            id="close-hits"
            type="button"
            variant="link"
          >
            收起结果
          </Button>
        </div>
        {hits.length ? hits : <p>没有找到相关原文，可以换个词试试。</p>}
      </Card>,
    );
  };
  paintHits();
  window.scrollTo(0, state.scroll);
  if (paintedRoute?.startsWith("document/")) {
    const link = [...content.querySelectorAll("a[href]")].find(
      (a) => a.getAttribute("href") === state.returnHref,
    );
    const row =
      state.returnId &&
      content.querySelector(`[data-material="${CSS.escape(state.returnId)}"]`);
    (row || link?.closest(".library-hit, .library-resume, tr"))?.classList.add(
      "return-location",
    );
  }
}
async function reviewSourceQuestion(documentId, key, section = "") {
  try {
    const q = await api(`documents/${documentId}/review`, { key });
    showModal(
      <>
        <h2>对照原卷核对</h2>
        <p className="subtle">
          此处会展示参考答案和解析。确认题目、选项、答案和计算步骤后，再选择“确认无误”。
        </p>
        <p className="prose">{q.stem}</p>
        {q.options.map((o) => (
          <p key={o.key}>
            {o.key}. {o.text}
          </p>
        ))}
        <div className="answer">
          <p>原卷参考答案：{q.answer || "尚未填写"}</p>
          <div className="prose">{q.analysis || "尚未填写解析"}</div>
        </div>
        {q.quality.reasons.length ? (
          <Alert className="warning" variant="warning" role="status">
            {q.quality.reasons.join("；")}
          </Alert>
        ) : (
          ""
        )}
        <Button
          className="button secondary"
          target="_blank"
          rel="noopener"
          href={pdfLink({ id: documentId }, q.page)}
          as="a"
          variant="outline-primary"
        >
          打开原卷第 {q.page} 页
        </Button>
        <label className="field">
          <span>哪里有疑问（选填）</span>
          <Form.Control
            id="quality-reason"
            maxLength="300"
            placeholder="例如：选项少了一行，或计算步骤有出入"
          />
        </label>
        <div className="actions">
          <Button
            onClick={() => update("confirm")}
            id="confirm-question"
            type="button"
          >
            已对照原卷，确认无误
          </Button>
          <Button
            onClick={() => authorDialog(q, q.id)}
            className="secondary"
            id="edit-question"
            type="button"
            variant="outline-primary"
          >
            修改题目或解析
          </Button>
          <Button
            onClick={() => update("hold")}
            className="secondary"
            id="hold-question"
            type="button"
            variant="outline-primary"
          >
            先标为有疑问
          </Button>
          <Button
            onClick={() => documentDetail(documentId, section)}
            className="link"
            id="back-to-document"
            type="button"
            variant="link"
          >
            返回资料
          </Button>
        </div>
      </>,
    );
    const update = async (action) => {
      try {
        await api(`questions/${q.id}/quality`, {
          action,
          reason: dialogBody.querySelector("#quality-reason").value,
        });
        await documentDetail(documentId, section);
      } catch (e) {
        flash(e.message, true);
      }
    };
  } catch (e) {
    flash(e.message, true);
  }
}
async function documentDetail(id, section = "", manage = false) {
  const version = routeVersion;
  const d = await api(`documents/${id}?section=${encodeURIComponent(section)}`);
  if (version !== routeVersion) return;
  const p = d.progress;
  if (d.kind === "guide" && !manage) {
    if (!location.hash.startsWith(`#document/${id}`)) {
      location.hash = `#document/${id}`;
      return;
    }
    if (
      trainingDialog.current.open &&
      !dialog.classList.contains("qa-assistant-dialog")
    )
      trainingDialog.current.close();
    renderReader(content, {
      locateVersion: routeVersion,
      doc: d,
      course,
      api,
      courseName: courseLabel || "当前课程",
      onAsk: (options) =>
        openDocumentQA(
          null,
          null,
          null,
          options.initialQuestion || "",
          options,
        ),
      onContext: (reference) => {
        readingContext = reference;
        updateTeacherContext();
      },
      onManage: () => documentDetail(id, section, true),
      onRead: () =>
        extractDocument(
          id,
          [".png", ".jpg", ".jpeg", ".webp", ".pdf"].includes(d.ext),
        ),
    });
    return;
  }
  const readyRows = [];
  const reviewRows = [];
  d.candidates.forEach((candidate, i) => {
    const row = (
      <div key={candidate.key} className="paper-question">
        <div>
          <strong>
            {candidate.section ? `卷（${candidate.section}）· ` : ""}第{" "}
            {candidate.originalNumber} 题
          </strong>
          <div className="paper-stem">{candidate.stem.slice(0, 130)}</div>
          <p className="meta">
            来自第 {candidate.page} 页
            {candidate.quality.state === "checked" ? " · 已人工确认" : ""}
          </p>
          {!candidate.ready && candidate.quality.reasons.length ? (
            <p className="meta">{candidate.quality.reasons.join("；")}</p>
          ) : (
            ""
          )}
        </div>
        <div className="actions">
          {candidate.questionId ? (
            <Button
              className="link"
              data-source-check={candidate.key}
              type="button"
              variant="link"
            >
              {candidate.ready ? "核对或纠错" : "查看原题与参考答案"}
            </Button>
          ) : (
            <Button
              className="secondary"
              data-candidate={i}
              type="button"
              variant="outline-primary"
            >
              对照资料，加入练习
            </Button>
          )}
        </div>
      </div>
    );
    (candidate.ready ? readyRows : reviewRows).push(row);
  });
  const directory = (title, rows) =>
    rows.length ? (
      <details className="paper-directory">
        <summary>
          {title}（{rows.length} 题）
        </summary>
        {rows}
      </details>
    ) : (
      ""
    );
  const materialManagementActions = [
    d.status === "extracted" ? (
      <Button
        onClick={() => extractDocument(id, false)}
        className="secondary"
        id="extract"
        type="button"
        variant="outline-primary"
      >
        重新读取文字
      </Button>
    ) : (
      ""
    ),
    d.pages.some((page) => page.scan) ? (
      <Button
        onClick={() => extractDocument(id, true)}
        className="secondary"
        id="ocr"
        type="button"
        variant="outline-primary"
      >
        识别扫描页
      </Button>
    ) : (
      ""
    ),
    d.ext !== ".pdf" ? (
      <Button
        className="button secondary"
        href={`/api/documents/${id}/file?course=${encodeURIComponent(course)}`}
        as="a"
        variant="outline-primary"
      >
        下载原资料
      </Button>
    ) : (
      ""
    ),
    d.canDelete ? (
      <Button
        onClick={() => deleteDocument(id, d, section)}
        className="danger-button"
        id="delete-document"
        type="button"
        variant="danger"
      >
        删除这份资料
      </Button>
    ) : (
      ""
    ),
  ].filter(Boolean);
  const materialManagement = materialManagementActions.length ? (
    <section className="material-management">
      <h3>资料管理</h3>
      <div className="actions">{materialManagementActions}</div>
    </section>
  ) : (
    ""
  );
  showModal(
    <section className="paper-overview">
      <header>
        <h2>{d.title}</h2>
        <p className="meta">
          {d.label}
          {d.pageCount ? ` · ${d.pageCount} 页` : ""}
          {d.version ? ` · ${d.version}` : ""}
        </p>
      </header>
      {d.sections.length ? (
        <label className="field">
          <span>选择一套试卷</span>
          <ChoiceField
            onChange={(value) => documentDetail(id, value)}
            id="source-section"
            defaultValue={section}
            aria-label="选择一套试卷"
            options={[
              { value: "", label: "全部试卷" },
              ...d.sections.map((s) => ({
                value: s.value,
                label: `${s.title} · ${s.progress.total} 题`,
              })),
            ]}
          />
        </label>
      ) : (
        ""
      )}
      {p.total ? (
        <p>
          已练 {p.completed} / {p.total} 题
          {p.active
            ? ` · 本次草稿已答 ${p.active.answered} / ${p.active.total} 题`
            : ""}
        </p>
      ) : (
        ""
      )}
      {d.kind === "guide" && d.note ? <p>{d.note}</p> : ""}
      <div className="actions material-primary-actions">
        {p.active ? (
          <Button
            onClick={() => startMaterial(id, "resume", section)}
            id="resume-document"
            type="button"
          >
            继续上次
          </Button>
        ) : p.ready ? (
          <>
            <Button
              onClick={() => startMaterial(id, "quick", section)}
              id="practice-document"
              type="button"
            >
              先练 5 题
            </Button>
            <Button
              onClick={() => startMaterial(id, "whole", section)}
              className="secondary"
              id="whole-document"
              disabled={p.held}
              type="button"
              variant="outline-primary"
            >
              {d.kind === "chapter" ? "整章练习" : "整卷练习"}（{p.total} 题）
            </Button>
          </>
        ) : (
          ""
        )}
        {d.ext === ".pdf" ? (
          <Button
            className="button secondary"
            target="_blank"
            rel="noopener"
            href={pdfLink(d)}
            as="a"
            variant="outline-primary"
          >
            打开原 PDF
          </Button>
        ) : (
          ""
        )}
      </div>
      <div className="actions material-resource-actions">
        <Button
          onClick={(event) => {
            const source = dialogBody.querySelector("#source-original");
            source.hidden = !source.hidden;
            event.currentTarget.setAttribute(
              "aria-expanded",
              String(!source.hidden),
            );
            event.currentTarget.textContent = source.hidden
              ? `查看资料原文${d.pages.length ? `（${d.pages.length} 页）` : ""}`
              : "收起资料原文";
          }}
          className="secondary"
          id="toggle-source-original"
          aria-expanded="false"
          type="button"
          variant="outline-primary"
        >
          查看资料原文{d.pages.length ? `（${d.pages.length} 页）` : ""}
        </Button>
        <Button
          onClick={() =>
            trainingAIView.open({
              route: `training/documents/${id}/ai`,
              course: d.course,
              document: true,
              pageCount: d.pageCount,
            })
          }
          className="secondary"
          id="material-ai"
          type="button"
          variant="outline-primary"
        >
          帮我梳理重点
        </Button>
        {d.status !== "extracted" ? (
          <Button
            onClick={() =>
              extractDocument(
                id,
                [".png", ".jpg", ".jpeg", ".webp", ".pdf"].includes(d.ext),
              )
            }
            className="secondary"
            id="read-document"
            type="button"
            variant="outline-primary"
          >
            开始读取资料
          </Button>
        ) : (
          ""
        )}
      </div>
      {!d.importedCount && d.duplicates.length ? (
        <Alert className="warning" variant="warning" role="status">
          有 {d.duplicates.length} 道题和已有题目很像，加入前可以先比较一下。
        </Alert>
      ) : (
        ""
      )}
      {p.held ? (
        <Alert className="warning" variant="warning" role="status">
          {p.held} 道题待核对，核对完成后可练整卷。
        </Alert>
      ) : (
        ""
      )}
      {materialManagement}
      {directory("待核对题目", reviewRows)}
      {directory("可练题目", readyRows)}
      {!d.candidates.length && d.category !== "guide" ? (
        <p>还没有找到完整题目，可先检查资料原文。</p>
      ) : (
        ""
      )}
      <section id="source-original" className="source-original" hidden>
        {d.pages.map((page) => (
          <details key={page.page}>
            <summary>
              第 {page.page} 页{page.scan ? " · 这一页还看不清" : ""}
            </summary>
            <pre>{page.text}</pre>
          </details>
        ))}
      </section>
    </section>,
  );

  dialogBody
    .querySelectorAll("[data-source-check]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          reviewSourceQuestion(id, button.dataset.sourceCheck, section)),
    );

  dialogBody.querySelectorAll("[data-candidate]").forEach(
    (button) =>
      (button.onclick = async () => {
        const candidate = d.candidates[Number(button.dataset.candidate)];
        let initial = {};
        try {
          initial = await api(`documents/${id}/review`, { key: candidate.key });
        } catch {}
        authorDialog({
          ...initial,
          ...candidate,
          sourceFile: id,
          sourcePage: candidate.page,
          candidateDocument: id,
          candidateKey: candidate.key,
        });
      }),
  );
}

function deleteDocument(id, doc, section = "") {
  showModal(
    <>
      <h2>删除这份资料？</h2>
      <p>《{doc.name}》的原文件和资料页记录会被删除，无法恢复。</p>
      <p className="subtle">
        已有题目、答题记录和练习进度会保留。如果某道题没有其他资料出处，它会暂时停止推荐练习。
      </p>
      <div className="actions">
        <Button
          onClick={async () => {
            const button = dialogBody.querySelector("#confirm-delete-document");
            button.disabled = true;
            try {
              await api(`documents/${id}/delete`, {});
              trainingDialog.current.close();
              if (location.hash.startsWith("#document/")) {
                const navigated = new Promise((resolve) =>
                  window.addEventListener("hashchange", resolve, {
                    once: true,
                  }),
                );
                location.hash = "#sources";
                await navigated;
              } else await render();
              flash("资料已删除，已有学习记录已保留。");
            } catch (error) {
              flash(error.message, true);
              button.disabled = false;
            }
          }}
          className="danger-button"
          id="confirm-delete-document"
          type="button"
          variant="danger"
        >
          删除资料
        </Button>
        <Button
          onClick={() => documentDetail(id, section)}
          className="secondary"
          id="cancel-delete-document"
          type="button"
          variant="outline-primary"
        >
          先不删除
        </Button>
      </div>
    </>,
  );
}

async function extractDocument(id, ocr) {
  try {
    const documentCourse = course;
    const job = await api(`documents/${id}/extract`, { ocr });
    showModal(
      <>
        <h2>正在读取资料</h2>
        <p id="job-progress">正在读取文件…</p>
        <p className="subtle">
          可以先做别的，整理好后可在相应分类中找到。第一次识别图片可能需要多等一会儿。
        </p>
      </>,
    );
    const poll = async () => {
      try {
        const jobs = await api(
          `jobs?course=${encodeURIComponent(documentCourse)}`,
        );
        const j = jobs.find((j) => j.id === job.id);
        const p = dialogBody.querySelector("#job-progress");
        if (p)
          p.textContent =
            j.status === "failed" ? j.error : `正在读取资料 ${j.progress}%`;
        if (j.status === "completed") {
          if (course === documentCourse && trainingDialog.current.open && p) {
            await render();
            await documentDetail(id);
          }
        } else if (j.status === "running") setTimeout(poll, 1500);
        else flash(j.error, true);
      } catch (error) {
        flash(error.message, true);
      }
    };
    setTimeout(poll, 1000);
  } catch (error) {
    flash(error.message, true);
  }
}

async function settings() {
  const version = routeVersion;
  const h = await api("home");
  if (version !== routeVersion) return;
  const c = h.course;
  renderPage(
    content,
    <>
      {header("培训主题与备份", "培训主题、学习方式和日期可以随时调整。")}
      <div className="course-settings-grid">
        <Card className="panel">
          <h2>你现在参加什么培训？</h2>
          <p className="subtle">
            先填写培训主题就可以开始；如果有考试，再补充考试科目和日期。
          </p>
          <Form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api("course", Object.fromEntries(new FormData(e.target)));
                flash("培训主题已保存。");
                render();
              } catch (error) {
                flash(error.message, true);
              }
            }}
            id="course-form"
          >
            <label className="field">
              <span>培训主题或考试科目</span>
              <Form.Control
                name="subject"
                required
                maxLength="120"
                placeholder="例如：安全生产培训、项目管理、资格考试"
                defaultValue={c.subject}
              />
            </label>
            <div className="field-row">
              <label className="field">
                <span>学习目标</span>
                <ChoiceField
                  name="mode"
                  defaultValue={c.mode}
                  aria-label="学习目标"
                  options={[
                    { value: "exam", label: "备考／完成测验" },
                    { value: "review", label: "持续学习" },
                  ]}
                />
              </label>
              <label className="field">
                <span>考试或培训日期（选填）</span>
                <Form.Control
                  name="examDate"
                  type="date"
                  defaultValue={c.examDate || ""}
                />
              </label>
            </div>
            <div className="actions">
              <Button type="submit">保存</Button>
              <Button
                onClick={async () => {
                  const c = await api("course/new", {});
                  course = c.id;
                  await api("course/select", { id: course });
                  render();
                }}
                type="button"
                className="link"
                id="new-course"
                variant="link"
              >
                再建一个培训课程
              </Button>
            </div>
          </Form>
        </Card>
        <Card className="panel">
          <h2>保存学习记录</h2>
          <p className="subtle">
            完整备份会把原始资料、学习记录、AI
            内容和笔记放进一个文件，方便换设备继续学。
          </p>
          <div className="actions">
            <Button
              onClick={() => backupView("download")}
              className="secondary"
              id="backup"
              type="button"
              variant="outline-primary"
            >
              下载完整备份
            </Button>
            <Button
              onClick={() => backupView("restore")}
              className="secondary"
              id="restore-full"
              type="button"
              variant="outline-primary"
            >
              恢复完整备份
            </Button>
          </div>
          <details className="advanced-tools">
            <summary>更多学习工具</summary>
            <p className="note">旧版 JSON 不包含原文件、AI 内容和笔记。</p>
            <Button
              onClick={() => download()}
              className="secondary"
              id="backup-legacy"
              type="button"
              variant="outline-primary"
            >
              下载旧版 JSON
            </Button>
            <Button
              onClick={() => {
                let selectedFile;
                showModal(
                  <>
                    <h2>读取以前的学习记录</h2>
                    <p>读取后会新增一门科目，方便你分别查看。</p>
                    <FilePicker
                      id="backup-file"
                      accept=".json"
                      onFiles={([file]) => {
                        selectedFile = file;
                        dialogBody.querySelector("#legacy-file-name").textContent = file.name;
                      }}
                    >
                      <Button variant="secondary">选择旧版备份文件</Button>
                    </FilePicker>
                    <p id="legacy-file-name" role="status" />
                    <Button id="restore-now" type="button">
                      读取学习记录
                    </Button>
                  </>,
                );
                dialogBody.querySelector("#restore-now").onclick = async () => {
                  try {
                    const file = selectedFile;
                    if (!file) throw new Error("请先选择以前保存的学习记录。");
                    const data = JSON.parse(await file.text());
                    const r = await api("backup/import", data);
                    course = r.id;
                    await api("course/select", { id: course });
                    trainingDialog.current.close();
                    flash("备份已恢复为新课程");
                    location.hash = "#home";
                    render();
                  } catch (error) {
                    flash(error.message, true);
                  }
                };
              }}
              className="secondary"
              id="restore"
              type="button"
              variant="outline-primary"
            >
              读取旧版学习记录
            </Button>
            <p className="subtle">
              如果你使用 Anki 复习，也可以把已经练过的题目带过去。
            </p>
            <Button
              onClick={() => download("anki")}
              className="secondary"
              id="anki"
              type="button"
              variant="outline-primary"
            >
              导出到 Anki
            </Button>
          </details>
        </Card>
      </div>
    </>,
  );

  const backupView = async (mode) => {
    try {
      const { FullBackupView } = await import("./full-backup.jsx");
      const view = new FullBackupView({
        api,
        modal: showModal,

        getToken: () => token,
        onRestore: async (result) => {
          course = result.courses[0].id;
          await api("course/select", { id: course });
          fillCourses((await api("bootstrap")).courses);
          trainingDialog.current.close();
          location.hash = "#home";
          await render();
          flash(
            result.warnings.length
              ? result.warnings.join("；")
              : "完整备份已恢复为新课程，原有记录已保留。",
          );
        },
      });
      view[mode](course);
    } catch (error) {
      flash(error.message, true);
    }
  };
}

async function modelManagement() {
  const version = routeVersion;
  const { ModelManagementView } = await import("./model-management.jsx");
  if (version !== routeVersion) return;
  renderComponent(content, createElement(ModelManagementView, { api }));
}

let paintedRoute = null;
const workspaceLoading = document.querySelector("#workspace-loading");

async function finishLoadingCycle(indicator) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const animation = indicator?.getAnimations()[0];
  if (!animation) return;
  const { duration, progress } = animation.effect.getComputedTiming();
  if (progress !== null && typeof duration === "number") {
    await new Promise((resolve) => setTimeout(resolve, duration * (1 - progress)));
  }
}

async function render() {
  const version = ++routeVersion;
  renderPage(notice, "");
  clearInterval(timer);
  const route = location.hash.slice(1).split("?")[0] || "home";
  document.querySelector("#qa-launcher").hidden =
    route === "ask" || route.startsWith("document/");
  if (!route.startsWith("document/")) readingContext = null;
  if (!route.startsWith("session/")) practiceContext = null;
  updateTeacherContext();
  document.querySelectorAll("[data-nav]").forEach((a) => {
    const active =
      a.dataset.nav ===
      (route.startsWith("session/")
        ? "questions"
        : route.startsWith("document/")
          ? "sources"
          : route);
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (
    route.startsWith("session/") &&
    paintedRoute !== route &&
    paintedRoute !== "questions"
  )
    bankReturn = null;
  const changing = paintedRoute !== route && route !== "ask";
  const loading = document.querySelector("#route-loading");
  loading.hidden = !changing || !workspaceLoading.hidden;
  content.inert = changing && paintedRoute !== null;
  try {
    if (route.startsWith("session/")) await session(route.split("/")[1]);
    else if (route.startsWith("document/"))
      await documentDetail(route.split("/")[1]);
    else if (route === "questions") await questions();
    else if (route === "review") await review();
    else if (route === "report") await report();
    else if (route === "sources") await sources();
    else if (route === "ask") await ask();
    else if (route === "models") await modelManagement();
    else if (route === "settings") await settings();
    else await home();
    if (version === routeVersion) {
      if (!workspaceLoading.hidden)
        await finishLoadingCycle(workspaceLoading.querySelector(".ant-spin-dot-spin"));
      else if (!loading.hidden)
        await finishLoadingCycle(loading.querySelector(".ant-spin-dot-spin"));
    }
    if (version === routeVersion && route !== paintedRoute) {
      paintedRoute = route;
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        content.animate(
          [
            { opacity: 0.86, transform: "translateY(7px)" },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: 220, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
        );
        const summary = content.querySelector(
          ".report-overview, .library-resume h2, .bank-results-bar, .review-queue h2, .course-settings-grid h2",
        );
        for (const element of [content.querySelector("h1"), summary]) {
          element?.animate([{ opacity: 0.72 }, { opacity: 1 }], {
            duration: 150,
            easing: "ease-out",
          });
        }
      }
    }
  } catch (error) {
    if (version === routeVersion)
      renderPage(
        content,
        <>
          <Alert className="error" variant="danger" role="alert">
            {error.message}
          </Alert>
          <a href="#home">回到今天的学习</a>
        </>,
      );
  } finally {
    if (version === routeVersion) {
      workspaceLoading.hidden = true;
      loading.hidden = true;
      content.inert = false;
    }
  }
}
window.addEventListener("hashchange", () => {
  render();
});
try {
  const bootstrap = await api("bootstrap");
  token = bootstrap.token;
  course = bootstrap.activeCourse;
  fillCourses(bootstrap.courses);
  document.querySelector("#connection").textContent = "已连接";
  await render();
} catch (error) {
  workspaceLoading.hidden = true;
  flash(error.message, true);
}
