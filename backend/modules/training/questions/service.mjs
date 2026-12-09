import { requireValue } from "../../../platform/validation.mjs";
import { validateQuestion, publicQuestion } from "../questions/validation.mjs";
import { questionReady } from "../questions/quality.mjs";
import { exactQuestionKey } from "../questions/source-paper.mjs";
import { normalizeId } from "../archive/legacy.mjs";

export const methods = {
  bankCatalog(course) {
    this.course(course);
    return this.store
      .questions(course)
      .filter((q) => !q.parent)
      .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
      .map((q) => ({
        id: q.id,
        chapter: q.chapter || "未标注",
        topic:
          q.topic ||
          (q.concept && q.concept !== q.stem?.replace(/[（(][^）)]*[）)]/g, "").slice(0, 45) ? q.concept : "") ||
          "未标注",
        collection: q.collection || "",
        type: q.questionType || "unspecified",
        documents: [
          ...new Set(
            [
              q.sourceFile,
              ...(q.sourceRefs || []).map((ref) => ref.document),
            ].filter(Boolean),
          ),
        ],
        ready: questionReady(q),
      }));
  },

  classifyGroup(course, { ids, chapter, topic, questionType }) {
    this.course(course);
    requireValue(
      Array.isArray(ids) && ids.length && ids.length <= 10000,
      "请选择需要整理的题组。",
    );
    const fields = {};
    for (const [key, value] of Object.entries({ chapter, topic })) {
      if (!value) continue;
      requireValue(
        typeof value === "string" && value.trim() && value.trim().length <= 120,
        "分类名称请填写 1 到 120 个字。",
      );
      fields[key] = value.trim();
    }
    if (questionType) {
      requireValue(
        [
          "single",
          "multiple",
          "indefinite",
          "judgment",
          "unspecified",
        ].includes(questionType),
        "请选择有效的题型。",
      );
      fields.questionType = questionType;
    }
    requireValue(Object.keys(fields).length, "请选择题型或填写章节、专题。");
    this.store.transaction(() => {
      for (const id of new Set(ids)) {
        const q = this.store.question(course, id);
        requireValue(q && !q.parent, "题组已变化，请刷新后再试。");
        if (questionType && ["single", "judgment"].includes(questionType))
          requireValue(
            !q.answer || q.answer.length === 1,
            "组内包含多个正确选项的题，请先按题型筛选。",
          );
        if (questionType === "judgment")
          requireValue(
            q.options?.length === 2,
            "组内包含非两个选项的题，请缩小范围后再整理。",
          );
        this.store.putQuestion(
          course,
          {
            ...q,
            ...fields,
            ...(q.origin === "archive"
              ? { override: { ...q.override, ...fields } }
              : {}),
          },
          q.origin,
        );
      }
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return { count: new Set(ids).size };
  },

  search(
    course,
    {
      q = "",
      state = "",
      ability = "",
      concept = "",
      page = 1,
      pageSize = 30,
    } = {},
  ) {
    this.course(course);
    let questions = this.store.questions(course);
    if (q) {
      const needle = String(q).toLowerCase();
      let ids = new Set();
      if (needle.length >= 3) {
        const escaped = `"${needle.replace(/"/g, '""')}"`;
        ids = new Set(
          this.store.db
            .prepare("SELECT id FROM search WHERE course=? AND search MATCH ?")
            .all(course, escaped)
            .map((row) => row.id),
        );
      }
      questions = questions.filter(
        (item) =>
          ids.has(item.id) ||
          [
            item.id,
            item.title,
            item.stem,
            item.source,
            item.concept,
            item.chapter,
          ]
            .join(" ")
            .toLowerCase()
            .includes(needle),
      );
    }
    const events = this.store.events(course);
    const latest = new Map();
    for (const e of events) latest.set(e.question, e);
    if (state === "wrong")
      questions = questions.filter(
        (item) => latest.get(item.id)?.result === "wrong",
      );
    else if (state === "hesitant")
      questions = questions.filter((item) => latest.get(item.id)?.hesitant);
    else if (state === "ready") questions = questions.filter(questionReady);
    else if (state === "pending")
      questions = questions.filter((item) => item.pending);
    else if (state === "summary")
      questions = questions.filter((item) => !item.complete);
    if (ability)
      questions = questions.filter((item) => item.ability === ability);
    if (concept)
      questions = questions.filter((item) => item.concept === concept);
    questions.sort((a, b) => +b.id.slice(1) - +a.id.slice(1));
    page = Math.max(1, Number(page) || 1);
    pageSize = Math.min(100, Math.max(1, Number(pageSize) || 30));
    return {
      total: questions.length,
      page,
      pageSize,
      items: questions
        .slice((page - 1) * pageSize, page * pageSize)
        .map((item) => ({
          ...publicQuestion(item),
          lastResult: latest.get(item.id)?.result || null,
          lastHesitant: latest.get(item.id)?.hesitant || false,
        })),
    };
  },

  importQuestions(course, list) {
    this.course(course);
    requireValue(
      Array.isArray(list) && list.length > 0 && list.length <= 200,
      "每次导入 1–200 题",
    );
    const checked = list.map(validateQuestion);
    const existing = this.store.questions(course);
    const seen = new Set(existing.map(exactQuestionKey));
    for (const q of checked) {
      requireValue(
        !seen.has(q.fingerprint),
        "这份题目里有重复内容，先检查一下再导入。",
      );
      seen.add(q.fingerprint);
    }
    const ids = this.store.transaction(() => {
      let number = this.store.nextNumbers(course).question;
      const ids = checked.map((q) => {
        const id = normalizeId(`T${number++}`);
        this.store.putQuestion(
          course,
          { ...q, id, origin: "bank", createdAt: new Date().toISOString() },
          "bank",
        );
        return id;
      });
      this.store.markDirty(course);
      return ids;
    });
    this.store.materialize(course);
    return { ids, count: ids.length };
  },

  metadata(course, id, input) {
    const q = this.store.question(course, id);
    requireValue(q, "找不到这道题，请从题目列表重新打开。", 404);
    requireValue(
      typeof input.concept === "string" &&
        input.concept.trim() &&
        typeof input.ability === "string" &&
        input.ability.trim(),
      "请补上这道题的知识点和题型。",
    );
    const metadata = {
      concept: input.concept.trim().slice(0, 120),
      ability: input.ability.trim().slice(0, 80),
      chapter: String(input.chapter || "未标注").slice(0, 120),
    };
    this.store.transaction(() => {
      this.store.putQuestion(
        course,
        {
          ...q,
          ...metadata,
          override:
            q.origin === "archive"
              ? { ...q.override, ...metadata }
              : q.override,
        },
        q.origin,
      );
      for (const e of this.store.events(course))
        if (e.question === id) this.store.putEvent({ ...e, ...metadata });
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return publicQuestion(this.store.question(course, id));
  },

  verify(course, id, input) {
    const q = this.store.question(course, id);
    requireValue(q, "找不到这道题，请从题目列表重新打开。", 404);
    const checked = validateQuestion({ ...q, ...input });
    const quality = { state: "checked", at: new Date().toISOString() };
    this.store.transaction(() => {
      const correctedIds = new Set([id]);
      for (const copy of this.store
        .questions(course)
        .filter((item) => item.parent === id && item.pending)) {
        this.store.putQuestion(
          course,
          {
            ...copy,
            ...checked,
            source: copy.source,
            sourceFile: copy.sourceFile,
            sourcePage: copy.sourcePage,
            pending: true,
            status: copy.status,
            quality,
          },
          copy.origin,
        );
        correctedIds.add(copy.id);
      }
      this.store.putQuestion(
        course,
        {
          ...q,
          ...checked,
          quality,
          pending: false,
          status: "verified",
          override:
            q.origin === "archive"
              ? { ...q.override, ...checked, quality }
              : q.override,
        },
        q.origin,
      );
      for (const session of this.store.list("sessions", course)) {
        let updated = false;
        for (const event of session.results)
          if (correctedIds.has(event.question) && event.result === "ungraded") {
            event.result =
              event.answer === checked.answer ? "correct" : "wrong";
            event.expected = checked.answer;
            this.store.putEvent(event);
            const copy = this.store.question(course, event.question);
            this.store.putQuestion(
              course,
              { ...copy, pending: false, status: "graded" },
              copy.origin,
            );
            updated = true;
          }
        if (updated) {
          if (session.mode === "review") session.reviewRecap = this.reviewRecap(session);
          this.store.put("sessions", session);
        }
      }
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return publicQuestion(this.store.question(course, id));
  },
};
