import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpenText,
  CaretDown,
  ChatCircleDots,
  Check,
  CornersIn,
  CornersOut,
  House,
  Clock,
  ChartBar,
  GearSix,
  Plus,
  Lightbulb,
  MagnifyingGlass,
  Minus,
  PencilLine,
  Quotes,
  X,
} from "@phosphor-icons/react";
import "./prototype.css";
import {
  HomePage,
  MaterialImport,
  MaterialActions,
  ReadingNotes,
  ReviewPage,
  ProgressPage,
  SettingsPage,
  downloadDemo,
} from "./merged-flow.jsx";

const STORAGE = "teacher-desktop-preview-v1";
const courses = {
  economics: {
    name: "中级经济师",
    subjects: ["经济基础知识", "工商管理"],
    docs: [
      {
        id: "demand",
        name: "需求与供给",
        subject: "经济基础知识",
        kind: "章节讲义",
        pages: [
          {
            title: "需求量变了，还是需求变了？",
            chapter: "第一章 · 市场需求、供给与均衡价格",
            lead: "先看变化的原因，再判断属于哪一种变化。",
            sections: [
              {
                title: "需求量的变动",
                text: "在其他条件不变时，商品自身价格的变化，会引起需求量的变化。这种变化表现为需求曲线上点的移动。",
                ref: "quantity",
              },
              {
                title: "需求的变动",
                text: "当收入、偏好等价格以外的因素变化时，同一价格下，人们愿意购买的数量也会改变。这种变化表现为整条需求曲线的移动。",
                ref: "demand",
              },
              {
                title: "放到生活里想一想",
                text: "同一杯奶茶，从 18 元降到 12 元，你愿意多买几杯，这是价格引起的需求量变化。如果价格没变，但你的收入增加了，愿意购买的数量也可能变化。",
                ref: "example",
              },
            ],
          },
          {
            title: "把判断顺序记下来",
            chapter: "第一章 · 市场需求、供给与均衡价格",
            lead: "遇到题目时，先找“什么条件发生了变化”。",
            sections: [
              {
                title: "第一步：找变化的原因",
                text: "如果变化的是商品自身价格，考虑需求量的变动；如果变化的是收入、偏好等其他条件，考虑需求的变动。",
                ref: "steps",
              },
              {
                title: "第二步：看图形怎么变化",
                text: "价格变化对应原有曲线上点的位置变化；其他条件变化对应需求曲线整体移动。判断原因比背住图形更重要。",
                ref: "curve",
              },
            ],
          },
        ],
      },
      {
        id: "notes",
        name: "概念辨析小结",
        subject: "经济基础知识",
        kind: "复习笔记",
        pages: [
          {
            title: "两个概念，一起对照",
            chapter: "复习笔记 · 市场需求",
            lead: "把相似概念放在一起，更容易找到区别。",
            sections: [
              {
                title: "比较变化的原因",
                text: "需求量的变动由商品自身价格变化引起；需求的变动由价格以外的因素变化引起。两者要从变化的原因加以区分。",
                ref: "compare",
              },
              {
                title: "记忆时抓住关键词",
                text: "先圈出题目里发生变化的条件，再决定如何分析。不要只看到“购买数量增加”，就急着判断是哪一种变化。",
                ref: "keywords",
              },
            ],
          },
        ],
      },
      {
        id: "business",
        name: "企业经营入门",
        subject: "工商管理",
        kind: "章节讲义",
        pages: [
          {
            title: "经营目标与经营决策",
            chapter: "第一章 · 企业管理",
            lead: "先明确希望达成什么，再比较可选择的办法。",
            sections: [
              {
                title: "目标与决策",
                text: "经营目标说明企业希望达成的结果，经营决策则需要比较可行的行动方案。目标会影响评价和选择方案的标准。",
                ref: "business",
              },
              {
                title: "用开书店来理解",
                text: "如果目标是让附近居民更方便买书，那么位置、选书和营业时间都应围绕这一目标来比较。",
                ref: "business-example",
              },
            ],
          },
        ],
      },
    ],
    practice: {
      title: "先找出发生变化的条件",
      question:
        "某商品自身价格下降，其他条件保持不变。由此引起的购买数量变化属于什么？",
      options: ["需求量的变动", "需求的变动", "供给的变动", "消费者偏好的变动"],
      correct: 0,
    },
  },
  teaching: {
    name: "教师资格考试",
    subjects: ["综合素质", "教育知识与能力"],
    docs: [
      {
        id: "teaching",
        name: "理解学生的差异",
        subject: "综合素质",
        kind: "章节讲义",
        pages: [
          {
            title: "同一个知识点，可以怎样教？",
            chapter: "第一章 · 教育观",
            lead: "学生的起点不同，适合的讲解方式也可能不同。",
            sections: [
              {
                title: "关注学习起点",
                text: "了解学生已有的知识与学习困难，有助于选择适合的教学内容、节奏和支持方式。不能仅凭一次表现判断学生的全部能力。",
                ref: "student",
              },
              {
                title: "提供不同的理解路径",
                text: "同一概念可以通过文字说明、具体例子和实际操作等方式帮助理解。教学支持需要根据学生的学习情况适当调整。",
                ref: "paths",
              },
            ],
          },
        ],
      },
      {
        id: "learning",
        name: "学习方法小结",
        subject: "教育知识与能力",
        kind: "复习笔记",
        pages: [
          {
            title: "怎样判断自己真的理解了？",
            chapter: "学习方法 · 理解与应用",
            lead: "能用自己的话说明，并换一个例子运用，是检查理解的好办法。",
            sections: [
              {
                title: "从复述到应用",
                text: "记住原句与理解概念并不完全相同。可以尝试用自己的话解释，再举一个新的例子检查理解。",
                ref: "learning",
              },
            ],
          },
        ],
      },
    ],
    practice: {
      title: "选择合适的教学支持",
      question: "学生暂时没理解一个概念，教师首先可以采用哪一种做法？",
      options: [
        "仅重复原来的定义",
        "根据学生的困难换一个例子说明",
        "立即认定学生不适合学习",
        "跳过之后的全部内容",
      ],
      correct: 1,
    },
  },
};

function fresh(id) {
  return {
    messages: [],
    draft: "",
    quote: null,
    subject: courses[id].subjects[0],
    scope: "subject",
    view: "home",
    docId: courses[id].docs[0].id,
    page: 0,
    selected: null,
    submitted: false,
    chatScroll: 0,
    imported: [],
    recentDocs: [],
    lastActivity: "reading",
    notes: {},
    records: [],
    uncertain: false,
    thought: "",
    practiceMode: "quick",
    practiceStartedAt: null,
    practiceId: crypto.randomUUID(),
    goal: "",
    examDate: "",
  };
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE));
    if (saved?.economics && saved?.teaching)
      return Object.fromEntries(
        Object.keys(courses).map((id) => [id, { ...fresh(id), ...saved[id] }]),
      );
  } catch {}
  return { economics: fresh("economics"), teaching: fresh("teaching") };
}

function makeResponse(request) {
  const { exam, subject, text, practice, submitted, topic } = request;
  const course = courses[exam];
  if (request.imported)
    return {
      role: "teacher",
      text: "你刚添加的资料可以先在阅读页查看。这版原型的老师还没有接入新文件检索，我不会用其他示例讲义来冒充这份资料的依据。",
      refs: [],
      practice,
      subject,
      topic,
    };
  const teaching = exam === "teaching";
  const learning = teaching && subject === "教育知识与能力" && !practice;
  const business = subject === "工商管理" && !practice;
  const direct = /答案|选哪|选什么|正确选项/.test(text);
  let answer;
  if (practice && !submitted) {
    answer = teaching
      ? "先想一想：学生还没理解时，我们需要先了解他卡在哪里，再提供适合的帮助。你可以比较一下，哪些做法是在帮助理解，哪些做法只是急着下结论。先试着选一个，提交后我们再一起分析。"
      : "先找题目里发生变化的条件。是商品本身的价格变了，还是收入、偏好这些条件变了？接着想，这种变化发生在原有曲线上，还是会让整条曲线移动。你先试着判断，提交后我们再对照答案。";
    if (direct) answer = "这题还没提交，我先给你一点提示。\n\n" + answer;
  } else if (practice && submitted) {
    answer = teaching
      ? "这道示例题选 B。学生还没理解时，先根据他的困难换一个例子，有助于找到适合的理解路径。只重复原定义未必能解决困惑；一次没理解，也不能用来判断学生的全部能力。"
      : "这道示例题选 A「需求量的变动」。题目明确说，变化的是商品自身价格，其他条件保持不变，所以变化发生在原有需求曲线上。\n\nB「需求的变动」需要收入、偏好等其他条件发生变化。判断时先找原因，就不容易混淆。";
  } else if (business) {
    answer = /例子/.test(text)
      ? "比如你准备开一家社区书店。你先定下目标：让附近居民更方便买书。之后比较不同店址、图书种类和营业时间，就是围绕目标作决策。目标告诉你往哪里走，决策帮助你选怎么走。"
      : "可以先把它们拆开理解：经营目标是“希望达到什么结果”，经营决策是“从哪些办法里选一个”。先明确目标，才容易判断哪一种办法更合适。";
  } else if (learning) {
    answer = /例子/.test(text)
      ? "比如你刚记住了“因材施教”的定义，可以先合上资料，用自己的话解释，再举一个课本以外的例子。能说清楚例子为什么符合这个概念，才更容易判断自己是否理解。"
      : "可以先合上资料，试着用自己的话解释，再举一个新的例子。只会复述原句时，还可以再练习应用；说不顺的地方，就是值得回到资料里多看一眼的地方。";
  } else if (teaching) {
    answer = /例子/.test(text)
      ? "比如讲“分数”时，有的学生看定义就明白了，有的学生需要先看一张饼怎么分。换一个例子，是给他另一条理解的路。我们先观察他卡在哪一步，再调整讲解方式。"
      : "可以这样理解：先看看学生已经懂了什么、卡在哪里，再决定怎么讲。一次没有听懂，不代表他没有能力；换一种说法、举个例子，或者实际做一遍，都可能帮助他理解。";
  } else if (/梳理|重点/.test(text)) {
    answer =
      "这一页先抓住三点：\n\n1. 先找变化的原因，不要只看买得多还是少。\n2. 商品自身价格变了，对应需求量的变动。\n3. 收入、偏好等其他条件变了，对应需求的变动。\n\n读完后可以合上资料，用自己的话说一遍，再练一道题。";
  } else if (/例子/.test(text)) {
    answer =
      "想象你去买奶茶：\n\n同一杯奶茶从 18 元降到 12 元，你因此多买了几杯。这是商品本身价格变化，引起「需求量的变动」。\n\n如果奶茶价格没变，但你的收入增加了，你愿意购买的数量也变了，这时考虑的是「需求的变动」。\n\n所以，先问自己：到底是什么条件变了？";
  } else if (/简单|一句话/.test(text)) {
    answer =
      "先只记这一点：\n\n商品自己的价格变了，看「需求量」；收入、偏好等其他条件变了，看「需求」。\n\n遇到题目先圈出变化的原因，再作判断。";
  } else {
    answer =
      "这里容易混淆，我们先看“什么条件变了”。\n\n如果是商品自身价格变了，其他条件不变，就看「需求量的变动」；如果是收入、偏好等条件变了，就看「需求的变动」。\n\n两种情况都可能表现为买得更多或更少，所以不能只看购买数量，要先找变化的原因。";
  }
  const unsupported = /天气|股票推荐|推荐股票|代码|明天|考了多少分/.test(text);
  if (unsupported)
    return {
      role: "teacher",
      text: "这个问题在当前演示资料里没有对应依据。这版原型主要展示讲解概念、举例和做题提示；你可以试试问一个与当前资料有关的问题。",
      refs: [],
      practice,
      subject,
      topic,
    };
  const refs = learning
    ? [
        {
          doc: "learning",
          page: 0,
          ref: "learning",
          quote: course.docs[1].pages[0].sections[0].text,
        },
      ]
    : teaching
      ? [
          {
            doc: "teaching",
            page: 0,
            ref: "paths",
            quote: course.docs[0].pages[0].sections[1].text,
          },
        ]
      : business
        ? [
            {
              doc: "business",
              page: 0,
              ref: "business",
              quote: course.docs[2].pages[0].sections[0].text,
            },
          ]
        : [
            {
              doc: "demand",
              page: 0,
              ref: "quantity",
              quote: course.docs[0].pages[0].sections[0].text,
            },
            {
              doc: "notes",
              page: 0,
              ref: "compare",
              quote: course.docs[1].pages[0].sections[0].text,
            },
          ];
  return { role: "teacher", text: answer, refs, practice, subject, topic };
}

export function App() {
  const [exam, setExam] = useState("economics");
  const [all, setAll] = useState(load);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [selection, setSelection] = useState(null);
  const [highlight, setHighlight] = useState(null);
  const [busy, setBusy] = useState({});
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [notesOpen, setNotesOpen] = useState(false);
  const [importRequested, setImportRequested] = useState(false);
  const [deleted, setDeleted] = useState(null);
  const [clockTick, setClockTick] = useState(Date.now());
  const picker = useRef(null);
  const article = useRef(null),
    messages = useRef(null),
    input = useRef(null),
    launcher = useRef(null),
    workspace = useRef(null);
  const scrolls = useRef({}),
    readingScroll = useRef({}),
    timers = useRef(new Set());
  const conversationState = useRef(null);
  const panelWasOpen = useRef(open);
  const state = all[exam];
  const course = {
    ...courses[exam],
    docs: [...courses[exam].docs, ...state.imported],
  };
  const doc = course.docs.find((d) => d.id === state.docId) || course.docs[0];
  const page = doc.pages[state.page] || doc.pages[0];
  const update = (patch, id = exam) =>
    setAll((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        ...(typeof patch === "function" ? patch(prev[id]) : patch),
      },
    }));
  const inform = (text) => {
    setNotice(text);
    const timer = setTimeout(() => setNotice(""), 3800);
    timers.current.add(timer);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(all));
    } catch {
      setNotice("浏览器暂时存不下这些内容，请先到考试设置中导出演示记录。");
    }
  }, [all]);
  useEffect(() => {
    if (importRequested && state.view === "library" && picker.current) {
      picker.current.click();
      setImportRequested(false);
    }
  }, [importRequested, state.view, exam]);
  useEffect(() => {
    if (
      state.practiceMode !== "timed" ||
      !state.practiceStartedAt ||
      state.submitted
    )
      return;
    const interval = setInterval(() => setClockTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [exam, state.practiceMode, state.practiceStartedAt, state.submitted]);
  useEffect(() => {
    if (
      state.practiceMode === "timed" &&
      state.practiceStartedAt &&
      !state.submitted &&
      clockTick - state.practiceStartedAt >= 600000
    )
      submitPractice(true);
  }, [clockTick, exam]);
  useEffect(() => {
    if (panelWasOpen.current && !open) launcher.current?.focus();
    panelWasOpen.current=open;
  }, [open]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    const keydown = (e) => {
      if (e.key === "Escape") {
        if (scopeOpen) {
          setScopeOpen(false);
          return;
        }
        setOpen(false);
        setSelection(null);
        launcher.current?.focus();
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [scopeOpen]);
  useEffect(() => {
    const previous = conversationState.current;
    const restore = !previous?.open || previous.exam !== exam;
    if (messages.current && open)
      messages.current.scrollTop = restore
        ? (scrolls.current[exam] ?? messages.current.scrollHeight)
        : messages.current.scrollHeight;
    conversationState.current = { open, exam };
  }, [open, exam, state.messages.length, busy[exam]]);
  useEffect(() => {
    setSelection(null);
    if (!highlight && workspace.current)
      workspace.current.scrollTop =
        readingScroll.current[
          `${exam}:${state.view}:${doc.id}:${state.page}`
        ] || 0;
    if (highlight && state.view === "reading") {
      const target = article.current?.querySelector(
        `[data-ref="${highlight.ref}"]`,
      );
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
      target?.focus({ preventScroll: true });
    }
  }, [exam, state.view, state.docId, state.page, highlight]);

  function changeExam(id) {
    setNotice("");
    setExam(id);
    setSelection(null);
    setHighlight(null);
    setScopeOpen(false);
    setFilter("all");
    setSearch("");
    setNotesOpen(false);
    setDeleted(null);
  }
  function navigate(view) {
    setNotice("");
    update({
      view,
      ...(view === "practice"
        ? {
            lastActivity: "practice",
            subject: course.subjects[0],
            ...(state.practiceMode === "timed" && !state.practiceStartedAt
              ? { practiceStartedAt: Date.now() }
              : {}),
          }
        : view === "reading"
          ? { subject: doc.subject }
          : {}),
    });
    setSelection(null);
    setHighlight(null);
    setScopeOpen(false);
  }
  function openDocument(item, pageNumber = 0, ref = null) {
    setNotesOpen(false);
    update({
      view: "reading",
      docId: item.id,
      page: pageNumber,
      subject: item.subject,
      lastActivity: "reading",
      recentDocs: [
        item.id,
        ...state.recentDocs.filter((id) => id !== item.id),
      ].slice(0, 5),
    });
    setHighlight(ref ? { doc: item.id, ref } : null);
    setSelection(null);
    setScopeOpen(false);
  }
  function showSource(ref) {
    const item = course.docs.find((d) => d.id === ref.doc);
    if (item) {
      openDocument(item, ref.page, ref.ref);
      inform("已打开引用的原文，对话保留在右侧。");
    }
  }
  function captureSelection() {
    const sel = window.getSelection();
    if (
      !sel?.rangeCount ||
      sel.isCollapsed ||
      !article.current?.contains(sel.anchorNode) ||
      !article.current?.contains(sel.focusNode)
    ) {
      setSelection(null);
      return;
    }
    const text = sel.toString().trim().slice(0, 600);
    if (!text) {
      setSelection(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    setSelection({
      text,
      doc: doc.id,
      page: state.page,
      left: Math.max(260, Math.min(rect.left, window.innerWidth - 190)),
      top: Math.max(90, Math.min(rect.bottom + 8, window.innerHeight - 60)),
    });
  }
  function quoteSelection() {
    update({
      quote: { text: selection.text, doc: selection.doc, page: selection.page },
      draft: state.draft || "这句话怎么理解？",
    });
    setSelection(null);
    setOpen(true);
    window.getSelection()?.removeAllRanges();
    setTimeout(() => input.current?.focus(), 80);
  }
  function ask(text = state.draft, intent = null) {
    text = text.trim();
    if (!text || busy[exam]) return;
    const isPractice =
      intent?.practice ??
      (state.view === "practice" || /这题|那题|题目|选项/.test(text));
    const subject =
      intent?.subject || (isPractice ? course.subjects[0] : state.subject);
    const request = {
      exam,
      text,
      subject,
      practice: isPractice,
      submitted: state.submitted,
      quote: state.quote,
      scope: state.scope,
      topic: intent?.topic || doc.id,
      imported:
        !isPractice &&
        (intent?.topic
          ? !courses[exam].docs.some((d) => d.id === intent.topic)
          : doc.imported),
    };
    const result = makeResponse(request);
    setOpen(true);
    const id = exam;
    update(
      (prev) => ({
        messages: [
          ...prev.messages,
          {
            role: "student",
            text: request.text,
            quote: request.quote,
            subject: request.subject,
          },
        ],
        draft: "",
        quote: null,
      }),
      id,
    );
    setBusy((prev) => ({ ...prev, [id]: true }));
    const timer = setTimeout(() => {
      update((prev) => ({ messages: [...prev.messages, result] }), id);
      setBusy((prev) => ({ ...prev, [id]: false }));
      timers.current.delete(timer);
    }, 650);
    timers.current.add(timer);
  }
  function followup(text, message) {
    ask(text, {
      practice: message.practice,
      topic: message.topic,
      subject: message.subject,
    });
  }
  function changeSubject(subject) {
    const nextDoc = course.docs.find((d) => d.subject === subject);
    update({ subject, docId: nextDoc.id, page: 0 });
    setSelection(null);
    setHighlight(null);
    setScopeOpen(false);
  }

  function addMaterials() {
    navigate("library");
    setImportRequested(true);
  }
  function saveMaterials(items) {
    setSearch("");
    setFilter("all");
    const known = new Set(state.imported.map((item) => item.fingerprint));
    const added = items.filter((item) => {
      if (known.has(item.fingerprint)) return false;
      known.add(item.fingerprint);
      return true;
    });
    update({ imported: [...state.imported, ...added] });
    return { added: added.length, skipped: items.length - added.length };
  }
  function deleteMaterial(item) {
    update({
      imported: state.imported.filter((d) => d.id !== item.id),
      ...(state.docId === item.id ? { docId: course.docs[0].id, page: 0 } : {}),
    });
    setDeleted({ exam, item });
  }
  function startPractice(reset = false, mode = "quick") {
    navigate("practice");
    if (reset)
      update({
        view: "practice",
        subject: course.subjects[0],
        selected: null,
        submitted: false,
        uncertain: false,
        thought: "",
        practiceMode: mode,
        practiceId: crypto.randomUUID(),
        practiceStartedAt: mode === "timed" ? Date.now() : null,
      });
  }
  function submitPractice(expired = false) {
    if (state.submitted || (state.selected === null && !expired)) return;
    const record = {
      id: state.practiceId,
      at: new Date().toISOString(),
      selected: state.selected,
      correct: state.selected === course.practice.correct,
      uncertain: state.uncertain,
      thought: state.thought,
      mode: state.practiceMode,
    };
    update((prev) => ({
      submitted: true,
      records: prev.records.some((row) => row.id === record.id)
        ? prev.records
        : [...prev.records, record],
    }));
    if (expired) inform("时间到了，已保留这次作答。可以查看解析。");
  }
  function addExampleReview() {
    update((prev) => ({
      records: [
        ...prev.records,
        {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          selected: (course.practice.correct + 1) % 4,
          correct: false,
          uncertain: true,
          thought: "示例错因：只注意数量变化，没有先找原因。",
          mode: "quick",
          example: true,
        },
      ],
    }));
  }
  const remaining = Math.max(
    0,
    Math.ceil(
      (600000 - (clockTick - (state.practiceStartedAt || clockTick))) / 1000,
    ),
  );
  function textHit(item) {
    const needle = search.trim();
    if (!needle) return null;
    for (let pageIndex = 0; pageIndex < item.pages.length; pageIndex++) {
      for (const section of item.pages[pageIndex].sections) {
        const index = section.text.indexOf(needle);
        if (index >= 0)
          return {
            page: pageIndex,
            ref: section.ref,
            before: section.text.slice(Math.max(0, index - 25), index),
            match: needle,
            after: section.text.slice(
              index + needle.length,
              index + needle.length + 45,
            ),
          };
      }
    }
    return null;
  }
  const matching = course.docs.filter(
    (d) =>
      (filter === "all" || d.subject === filter) &&
      (`${d.name}${d.subject}${d.kind}`.includes(search.trim()) || textHit(d)),
  );
  const viewNames = {
    home: "今天学什么",
    review: "错题与复习",
    progress: "学习情况",
    settings: "考试设置与记录",
    reading: "阅读资料",
    practice: "做题",
    library: "我的资料",
  };
  const lastTeacherIndex = state.messages.findLastIndex(
    (m) => m.role === "teacher",
  );

  return (
    <div
      className={`app ${open ? "has-chat" : ""} ${expanded && open ? "wide-chat" : ""}`}
    >
      <aside className="sidebar">
        <a
          href="#home"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            navigate("home");
          }}
        >
          员工培训平台<span>每次学习，都有人陪你想明白。</span>
        </a>
        <label className="exam-label" htmlFor="exam">
          正在准备的考试
        </label>
        <select
          id="exam"
          value={exam}
          onChange={(e) => changeExam(e.target.value)}
        >
          {Object.entries(courses).map(([id, c]) => (
            <option key={id} value={id}>
              {c.name}
            </option>
          ))}
        </select>
        <nav aria-label="学习导航">
          <button
            className={state.view === "home" ? "active" : ""}
            onClick={() => navigate("home")}
          >
            <House size={20} />
            今天学什么
          </button>
          <button
            className={
              ["reading", "library"].includes(state.view) ? "active" : ""
            }
            onClick={() => navigate("library")}
          >
            <BookOpenText size={20} />
            我的资料
          </button>
          <button
            className={state.view === "practice" ? "active" : ""}
            onClick={() => navigate("practice")}
          >
            <PencilLine size={20} />
            做题
          </button>
          <button
            className={state.view === "review" ? "active" : ""}
            onClick={() => navigate("review")}
          >
            <Clock size={20} />
            错题与复习
          </button>
          <button
            className={state.view === "progress" ? "active" : ""}
            onClick={() => navigate("progress")}
          >
            <ChartBar size={20} />
            学习情况
          </button>
        </nav>
        <section className="sidebar-note">
          <p>资料放在一起，随时问老师。</p>
          <span>同一考试的讲义和笔记一起使用，无需给老师重复上传。</span>
        </section>
        <button
          className="sidebar-settings"
          onClick={() => navigate("settings")}
        >
          <GearSix size={18} />
          考试设置与记录
        </button>
        <div className="sidebar-footer">
          <span className="preview-tag">桌面交互预览</span>
          <p>资料、习题与回答均为演示内容。</p>
        </div>
      </aside>

      <main
        className="workspace"
        ref={workspace}
        onScroll={(e) => {
          readingScroll.current[
            `${exam}:${state.view}:${doc.id}:${state.page}`
          ] = e.currentTarget.scrollTop;
          setSelection(null);
        }}
      >
        <div className="topline">
          <span>
            {course.name}
            <span className="breadcrumb-divider">/</span>
            {viewNames[state.view]}
          </span>
          <span className="demo-label">演示空间</span>
        </div>
        {state.view === "home" && (
          <HomePage
            course={course}
            state={state}
            doc={doc}
            onRead={openDocument}
            onNavigate={navigate}
            onPractice={startPractice}
            onAdd={addMaterials}
          />
        )}
        {state.view === "review" && (
          <ReviewPage
            key={exam}
            course={course}
            state={state}
            onPractice={startPractice}
            onRead={openDocument}
            onExample={addExampleReview}
          />
        )}
        {state.view === "progress" && (
          <ProgressPage
            key={exam}
            course={course}
            state={state}
            onPractice={startPractice}
            onReview={() => navigate("review")}
            onRead={openDocument}
          />
        )}
        {state.view === "settings" && (
          <SettingsPage
            key={exam}
            course={course}
            state={state}
            onSave={update}
            notify={inform}
            onExport={() => downloadDemo(course, state)}
          />
        )}
        {state.view === "reading" && (
          <>
            <button className="back-link" onClick={() => navigate("library")}>
              <ArrowLeft size={16} />
              我的资料
            </button>
            <header className="reading-header">
              <div>
                <p className="eyebrow">
                  {doc.subject} · {doc.kind}
                </p>
                <h1>{doc.name}</h1>
                <p className="muted">{page.chapter}</p>
              </div>
              <button
                className="button secondary small"
                onClick={() => {
                  setOpen(true);
                  input.current?.focus();
                }}
              >
                <ChatCircleDots size={17} />
                问老师
              </button>
            </header>
            <div className="reading-tools">
              <span>
                第 {state.page + 1} / {doc.pages.length} 页
              </span>
              <span>选中不懂的句子，就能请老师讲讲</span>
            </div>
            <div className="reader-actions">
              <button
                className="button secondary small"
                onClick={() =>
                  ask("帮我梳理这一页的重点。", { practice: false })
                }
              >
                <Lightbulb size={16} />
                梳理这一页
              </button>
              <button
                className="button secondary small"
                onClick={() => setNotesOpen(!notesOpen)}
              >
                <PencilLine size={16} />
                {notesOpen ? "收起笔记" : "记笔记"}
                {state.notes[doc.id] ? " · 已有笔记" : ""}
              </button>
              {doc.subject === course.subjects[0] && !doc.imported && (
                <button
                  className="text-button"
                  onClick={() => startPractice(true)}
                >
                  练一道相关题
                  <ArrowRight size={15} />
                </button>
              )}
            </div>
            {notesOpen && (
              <ReadingNotes
                value={state.notes[doc.id] || ""}
                onChange={(text) =>
                  update({ notes: { ...state.notes, [doc.id]: text } })
                }
                onClose={() => setNotesOpen(false)}
              />
            )}
            <article
              className="paper"
              ref={article}
              onMouseUp={captureSelection}
              onKeyUp={captureSelection}
              aria-label="演示资料正文"
            >
              <span className="paper-label">
                {doc.imported ? "本次添加的资料" : "演示讲义"}
              </span>
              <h2>{page.title}</h2>
              <p className="lead">{page.lead}</p>
              {page.sections.map((section, i) => (
                <section
                  key={section.ref}
                  data-ref={section.ref}
                  tabIndex={-1}
                  className={
                    highlight?.doc === doc.id && highlight?.ref === section.ref
                      ? "source-highlight"
                      : ""
                  }
                >
                  <div className="section-heading">
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <h3>{section.title}</h3>
                  </div>
                  <p>{section.text}</p>
                </section>
              ))}
              <div className="paper-bottom">
                <span>
                  {doc.name} · 第 {state.page + 1} 页
                </span>
                <span>{doc.imported ? "仅此原型可见" : "演示资料"}</span>
              </div>
            </article>
            <div className="page-controls">
              <button
                className="button secondary"
                disabled={state.page === 0}
                onClick={() => {
                  update({ page: state.page - 1 });
                  setHighlight(null);
                }}
              >
                <ArrowLeft size={16} />
                上一页
              </button>
              <span>
                {state.page + 1} / {doc.pages.length}
              </span>
              <button
                className="button secondary"
                disabled={state.page === doc.pages.length - 1}
                onClick={() => {
                  update({ page: state.page + 1 });
                  setHighlight(null);
                }}
              >
                下一页
                <ArrowRight size={16} />
              </button>
            </div>
            <div className="quiet-action">
              <span>读完了，试着用一道题检验一下。</span>
              <button
                className="text-button"
                onClick={() => navigate("practice")}
              >
                去做一道题
                <ArrowRight size={15} />
              </button>
            </div>
          </>
        )}

        {state.view === "practice" && (
          <>
            <header className="page-header">
              <p className="eyebrow">
                {course.subjects[0]} ·{" "}
                {state.practiceMode === "timed"
                  ? "模拟考试"
                  : state.practiceMode === "review"
                    ? "错题复习"
                    : "随手练习"}
              </p>
              <h1>试着做一道题</h1>
              <p className="muted">
                卡住了可以问老师，先想一想，再看完整讲解。
              </p>
            </header>
            <div className="practice-switch" role="group" aria-label="练习方式">
              <button
                className={state.practiceMode !== "timed" ? "selected" : ""}
                disabled={state.submitted}
                onClick={() =>
                  update({ practiceMode: "quick", practiceStartedAt: null })
                }
              >
                随手练习
              </button>
              <button
                className={state.practiceMode === "timed" ? "selected" : ""}
                disabled={state.submitted}
                onClick={() => {
                  setClockTick(Date.now());
                  update({
                    practiceMode: "timed",
                    practiceStartedAt: state.practiceStartedAt || Date.now(),
                  });
                }}
              >
                模拟考试
              </button>
            </div>
            {state.practiceMode === "timed" && (
              <p className="mode-note">
                限时 10 分钟 · 本次演示 1 道题 · 时间到后自动提交
              </p>
            )}
            <section className="practice-card">
              <div className="practice-meta">
                <span className="pill">单选 · 示例题</span>
                <span>
                  {state.practiceMode === "timed" && !state.submitted ? (
                    <span className="countdown">
                      剩余 {String(Math.floor(remaining / 60)).padStart(2, "0")}
                      :{String(remaining % 60).padStart(2, "0")}
                    </span>
                  ) : (
                    "1 / 1"
                  )}
                </span>
              </div>
              <h2>{course.practice.title}</h2>
              <p className="question-text">{course.practice.question}</p>
              <fieldset disabled={state.submitted}>
                <legend className="sr-only">选择一个答案</legend>
                {course.practice.options.map((option, i) => (
                  <label
                    className={`answer-option ${state.selected === i ? "chosen" : ""} ${state.submitted && i === course.practice.correct ? "correct" : ""}`}
                    key={option}
                  >
                    <input
                      type="radio"
                      name={`answer-${exam}`}
                      checked={state.selected === i}
                      onChange={() => update({ selected: i })}
                    />
                    <b>{String.fromCharCode(65 + i)}</b>
                    <span>{option}</span>
                    {state.submitted && i === course.practice.correct && (
                      <Check size={18} />
                    )}
                  </label>
                ))}
              </fieldset>
              {!state.submitted && (
                <div className="practice-extra">
                  <label className="uncertain-toggle">
                    <input
                      type="checkbox"
                      checked={state.uncertain}
                      onChange={(e) => update({ uncertain: e.target.checked })}
                    />
                    这题我不太确定，之后再复习
                  </label>
                  <label className="thought-label">
                    记一句想法（选填）
                    <input
                      maxLength={300}
                      value={state.thought}
                      onChange={(e) => update({ thought: e.target.value })}
                      placeholder="例如：两个概念还是容易弄混"
                    />
                  </label>
                </div>
              )}
              {state.submitted && (
                <div className="practice-result" role="status">
                  <strong>
                    {state.selected === course.practice.correct
                      ? "这题做对了。"
                      : "我们一起看看区别。"}
                  </strong>
                  <p>
                    {exam === "economics"
                      ? "关键是变化的原因：商品自身价格变化，引起需求量的变动。"
                      : "先了解学生的困难，再换一种方式帮助理解。"}
                  </p>
                  <div className="option-explanations">
                    <h3>每个选项怎么判断</h3>
                    {course.practice.options.map((option, i) => (
                      <p key={option}>
                        <strong>
                          {String.fromCharCode(65 + i)}. {option}
                        </strong>
                        ：
                        {i === course.practice.correct
                          ? exam === "economics"
                            ? "题目只改变商品自身价格，其他条件不变。"
                            : "根据学生的困难换一种方式，帮助他理解。"
                          : exam === "economics"
                            ? i === 1
                              ? "需要收入、偏好等其他条件变化。"
                              : i === 2
                                ? "题干讨论购买数量，没有讨论生产者供给。"
                                : "题目已说明其他条件不变，偏好没有变化。"
                            : i === 0
                              ? "只重复原定义未必能解决学生的具体困惑。"
                              : i === 2
                                ? "一次没理解，不能用来判断学生的全部学习能力。"
                                : "直接跳过内容，没有帮助学生解决困难。"}
                      </p>
                    ))}
                  </div>
                  <button
                    className="text-button"
                    onClick={() =>
                      ask("我为什么选对或选错了？请分析这题的选项。", {
                        practice: true,
                      })
                    }
                  >
                    请老师讲讲这道题
                    <ArrowRight size={15} />
                  </button>
                </div>
              )}
              <div className="practice-actions">
                {!state.submitted ? (
                  <button
                    className="button"
                    disabled={state.selected === null}
                    onClick={() => submitPractice()}
                  >
                    提交答案
                  </button>
                ) : (
                  <button
                    className="button secondary"
                    onClick={() => startPractice(true, state.practiceMode)}
                  >
                    再试一次
                  </button>
                )}
                <button
                  className="text-button"
                  onClick={() => ask("给我一点提示。", { practice: true })}
                >
                  <Lightbulb size={18} />
                  {state.submitted ? "再讲一下思路" : "给我一点提示"}
                </button>
                {state.submitted && (
                  <button
                    className="text-button"
                    onClick={() => navigate("review")}
                  >
                    去错题与复习
                    <ArrowRight size={15} />
                  </button>
                )}
              </div>
            </section>
            <p className="under-note">
              只保存在这版原型中，不计入正式学习记录。
            </p>
          </>
        )}

        {state.view === "library" && (
          <>
            <div className="page-header-row">
              <header className="page-header">
                <p className="eyebrow">{course.name}</p>
                <h1>我的资料</h1>
                <p className="muted">讲义和笔记都在这里，老师会一起参考。</p>
              </header>
              <button className="button small" onClick={addMaterials}>
                <Plus size={17} />
                添加资料
              </button>
            </div>
            <MaterialImport
              key={exam}
              course={course}
              subject={state.subject}
              onAdd={saveMaterials}
              notify={inform}
              pickerRef={picker}
            />
            {deleted?.exam === exam && (
              <div className="undo-row" role="status">
                <span>已删除「{deleted.item.name}」</span>
                <button
                  className="text-button"
                  onClick={() => {
                    update({ imported: [...state.imported, deleted.item] });
                    setDeleted(null);
                  }}
                >
                  撤销删除
                </button>
              </div>
            )}
            <div className="filter-tabs" role="group" aria-label="按科目筛选">
              {["all", ...course.subjects].map((value) => (
                <button
                  key={value}
                  aria-pressed={filter === value}
                  className={filter === value ? "selected" : ""}
                  onClick={() => setFilter(value)}
                >
                  {value === "all" ? "全部资料" : value}
                </button>
              ))}
            </div>
            <label className="search-field">
              <MagnifyingGlass size={19} />
              <span className="sr-only">找一份资料</span>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="找资料，也可以搜知识点"
              />
            </label>
            <div className="material-list">
              {matching.map((item) => {
                const hit = textHit(item);
                return (
                  <article className="material-card" key={item.id}>
                    <span className="pill">
                      {item.subject} · {item.kind}
                    </span>
                    <h2>{item.name}</h2>
                    <p>
                      {item.imported
                        ? item.readable
                          ? "文字已读入 · 可打开阅读"
                          : "文件已加入 · 原型未解析"
                        : `${item.pages.length} 页 · 演示资料`}
                      {state.notes[item.id] ? " · 有笔记" : ""}
                    </p>
                    {hit && (
                      <div className="search-hit">
                        <p>
                          {hit.before}
                          <mark>{hit.match}</mark>
                          {hit.after}
                        </p>
                        <button
                          className="text-button"
                          onClick={() => openDocument(item, hit.page, hit.ref)}
                        >
                          查看这段原文 · 第 {hit.page + 1} 页
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    )}
                    <MaterialActions
                      item={item}
                      onRead={openDocument}
                      onPractice={() => startPractice(true)}
                      canPractice={
                        !item.imported && item.subject === course.subjects[0]
                      }
                      onDelete={deleteMaterial}
                    />
                  </article>
                );
              })}
              {!matching.length && (
                <div className="empty-search">
                  <h2>没有找到这份资料</h2>
                  <p>可以换个关键词，或看看其他科目。</p>
                  <button
                    className="button secondary"
                    onClick={() => {
                      setSearch("");
                      setFilter("all");
                    }}
                  >
                    查看全部资料
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {selection && (
        <button
          className="selection-action"
          style={{ left: selection.left, top: selection.top }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={quoteSelection}
        >
          <ChatCircleDots size={17} />
          请老师讲讲
        </button>
      )}

      <button
        ref={launcher}
        className={`chat-launcher ${open ? "visually-hidden" : ""}`}
        aria-label="打开问老师"
        aria-expanded={open}
        aria-controls="teacher-panel"
        onClick={() => {
          setOpen(true);
          setTimeout(() => input.current?.focus(), 60);
        }}
      >
        <ChatCircleDots size={23} weight="regular" />
        <span>问老师</span>
        {state.messages.length > 0 && (
          <span className="launcher-resume">接着聊</span>
        )}
      </button>

      {open && (
        <section
          id="teacher-panel"
          className="teacher-panel"
          aria-label="问老师悬浮窗"
        >
          <header className="teacher-header">
            <div>
              <div className="teacher-title">
                <ChatCircleDots size={24} />
                <h2>问老师</h2>
              </div>
              <p>不懂的地方，我们一起理一理。</p>
            </div>
            <div className="panel-controls">
              <button
                className="icon-button panel-size"
                aria-label={expanded ? "恢复窗口宽度" : "加宽窗口"}
                title={expanded ? "恢复窗口宽度" : "加宽窗口"}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? <CornersIn size={18} /> : <CornersOut size={18} />}
              </button>
              <button
                className="icon-button"
                aria-label="收起问老师"
                title="收起，稍后接着聊"
                onClick={() => {
                  setOpen(false);
                  launcher.current?.focus();
                }}
              >
                <Minus size={21} />
              </button>
            </div>
          </header>
          <div className="scope-wrap">
            <button
              className="scope-button"
              aria-expanded={scopeOpen}
              onClick={() => setScopeOpen(!scopeOpen)}
            >
              <span>
                {course.name}
                <span className="scope-dot">·</span>
                {state.scope === "exam" ? "全部科目" : state.subject}
              </span>
              <CaretDown size={15} />
            </button>
            {scopeOpen && (
              <div className="scope-menu">
                <p>老师参考哪些资料？</p>
                {(state.view === "practice"
                  ? course.subjects.slice(0, 1)
                  : course.subjects
                ).map((subject) => (
                  <button
                    key={subject}
                    onClick={() => {
                      changeSubject(subject);
                      update({
                        scope: "subject",
                        subject,
                        docId: course.docs.find((d) => d.subject === subject)
                          .id,
                        page: 0,
                      });
                    }}
                  >
                    <span>{subject}</span>
                    {state.scope === "subject" && state.subject === subject && (
                      <Check size={16} />
                    )}
                  </button>
                ))}
                <button
                  onClick={() => {
                    update({ scope: "exam" });
                    setScopeOpen(false);
                  }}
                >
                  <span>本考试全部资料</span>
                  {state.scope === "exam" && <Check size={16} />}
                </button>
                <small>切换考试请使用左侧选择框。</small>
              </div>
            )}
          </div>

          <div
            className="conversation"
            ref={messages}
            onScroll={(e) => {
              scrolls.current[exam] = e.currentTarget.scrollTop;
            }}
          >
            <div className="welcome-message">
              <span className="speaker">老师</span>
              <h3>
                {state.messages.length
                  ? "接着上次，慢慢弄明白。"
                  : state.view === "home"
                    ? "这次想学点什么？"
                    : state.view === "practice"
                      ? "卡在哪一步了？"
                      : "这部分哪里没看懂？"}
              </h3>
              <p>
                {state.view === "home"
                  ? "可以问概念、聊思路，也可以让我陪你看一份资料。"
                  : state.view === "practice"
                    ? "可以先聊概念和思路，交卷后再一起分析答案。"
                    : "直接问就好。也可以选中资料中的一句话，请我讲讲。"}
              </p>
              {!state.messages.length && (
                <div className="starter-actions">
                  <button
                    onClick={() =>
                      ask(
                        state.view === "practice"
                          ? "给我一点提示。"
                          : "这部分讲的是什么？",
                      )
                    }
                  >
                    {state.view === "practice"
                      ? "给我一点提示"
                      : "这部分讲的是什么"}
                  </button>
                  <button
                    onClick={() =>
                      ask(
                        state.view === "practice"
                          ? "解释一下题目里的概念。"
                          : "用生活中的例子讲讲。",
                      )
                    }
                  >
                    {state.view === "practice"
                      ? "解释题里的概念"
                      : "用生活中的例子讲讲"}
                  </button>
                </div>
              )}
            </div>
            {state.messages.map((message, i) => (
              <article className={`chat-message ${message.role}`} key={i}>
                <div className="message-meta">
                  <span className="speaker">
                    {message.role === "student" ? "我" : "老师"}
                  </span>
                  <span>{message.subject}</span>
                </div>
                {message.quote && (
                  <blockquote className="message-quote">
                    {message.quote.text}
                    <cite>
                      {
                        course.docs.find((d) => d.id === message.quote.doc)
                          ?.name
                      }{" "}
                      · 第 {message.quote.page + 1} 页
                    </cite>
                  </blockquote>
                )}
                <p className="message-text">{message.text}</p>
                {message.refs?.length > 0 && (
                  <details className="citations">
                    <summary>参考了 {message.refs.length} 处原文</summary>
                    {message.refs.map((ref, j) => (
                      <button
                        className="citation"
                        key={j}
                        onClick={() => showSource(ref)}
                      >
                        <BookOpenText size={17} />
                        <span>
                          {course.docs.find((d) => d.id === ref.doc)?.name}
                          <small>第 {ref.page + 1} 页 · 演示资料</small>
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    ))}
                  </details>
                )}
                {message.role === "teacher" && i === lastTeacherIndex && (
                  <div className="followups">
                    <button
                      disabled={busy[exam]}
                      onClick={() => followup("讲简单一点。", message)}
                    >
                      讲简单一点
                    </button>
                    <button
                      disabled={busy[exam]}
                      onClick={() => followup("再举个例子。", message)}
                    >
                      举个例子
                    </button>
                    {message.refs?.length > 0 && (
                      <button onClick={() => showSource(message.refs[0])}>
                        查看出处
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
            {busy[exam] && (
              <div className="answering" role="status">
                老师正在翻看相关资料…
              </div>
            )}
          </div>

          <div className="composer-area">
            {state.quote ? (
              <div className="composer-quote">
                <Quotes size={17} />
                <div>
                  <p>{state.quote.text}</p>
                  <small>
                    {course.docs.find((d) => d.id === state.quote.doc)?.name} ·
                    第 {state.quote.page + 1} 页
                  </small>
                </div>
                <button
                  className="icon-button"
                  aria-label="移除引用"
                  onClick={() => {
                    update({ quote: null });
                  }}
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <div className="current-context">
                <BookOpenText size={15} />
                <span>
                  {state.view === "practice"
                    ? "正在做：示例题 1"
                    : state.view === "reading"
                      ? `正在读：${doc.name} · 第 ${state.page + 1} 页`
                      : `参考：${course.name}的资料`}
                </span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
            >
              <label className="sr-only" htmlFor="teacher-question">
                想问什么？
              </label>
              <textarea
                ref={input}
                id="teacher-question"
                placeholder="想问什么？直接写在这里…"
                rows="3"
                maxLength={1000}
                value={state.draft}
                onChange={(e) => {
                  update({ draft: e.target.value });
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    e.keyCode !== 229
                  ) {
                    e.preventDefault();
                    ask();
                  }
                }}
              />
              <div className="composer-bottom">
                <span>Enter 发送 · Shift+Enter 换行</span>
                <button
                  className="send-button"
                  aria-label="发送问题"
                  type="submit"
                  disabled={!state.draft.trim() || !!busy[exam]}
                >
                  <ArrowUp size={19} weight="bold" />
                </button>
              </div>
            </form>
            <p className="preview-footnote">交互预览 · 回答与出处为演示内容</p>
          </div>
        </section>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
