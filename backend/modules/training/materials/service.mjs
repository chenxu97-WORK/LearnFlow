import { requireValue } from "../../../platform/validation.mjs";
import { validateQuestion } from "../questions/validation.mjs";
import { inspectQuestion, questionReady } from "../questions/quality.mjs";
import { exactQuestionKey } from "../questions/source-paper.mjs";

export function materialInfo(doc) {
  const name = doc.name
    .replace(/\.[^.]+$/, "")
    .replace(/【word】/gi, "")
    .replace(/【冯老师】/g, "")
    .trim();
  const range = name.match(/(?:第)?(\d+)\s*[-—–]\s*(\d+)\s*章/);
  const kind =
    doc.category === "support"
      ? "support"
      : doc.category === "answers"
        ? "answers"
        : /课后习题/.test(name)
          ? "chapter"
          : /月考/.test(name)
            ? "monthly"
            : /密押|模拟/.test(name)
              ? "mock"
              : doc.category === "guide"
                ? "guide"
                : "other";
  const label = {
    chapter: "章节习题",
    monthly: "月考试卷",
    mock: "模拟卷",
    guide: "复习讲义",
    support: "文字备份与核对图片",
    other: "其他资料",
    answers: "答案与解析",
  }[kind];
  return {
    kind,
    isPaper: doc.category === "paper" || ["chapter", "monthly", "mock"].includes(kind) ||
      (kind === "other" && Boolean(doc.candidates?.length)),
    label,
    title:
      kind === "chapter" && range
        ? `第 ${range[1]}—${range[2]} 章习题`
        : name.replace(/《经济基础》|经济基础[-－]?/g, "").trim() || name,
    chapterStart: range ? Number(range[1]) : null,
    chapterEnd: range ? Number(range[2]) : null,
  };
}

export class Materials {
  constructor(store, documents, study) {
    this.store = store;
    this.documents = documents;
    this.study = study;
  }
  entries(course, doc, section = "") {
    return (doc.candidates || [])
      .filter((c) => !section || String(c.section || "") === section)
      .map((candidate) => {
        const q =
          candidate.questionId &&
          this.store.question(course, candidate.questionId);
        let quality = q
          ? inspectQuestion(q)
          : {
              state: "held",
              blocked: true,
              reasons: candidate.reviewReasons?.length
                ? candidate.reviewReasons
                : ["题目和参考答案还需确认"],
            };
        const ready = questionReady(q);
        if (!ready && !quality.blocked)
          quality = {
            state: "held",
            blocked: true,
            reasons: ["参考答案还需确认"],
          };
        return { ...candidate, ready, quality };
      });
  }
  progress(course, doc, section = "") {
    const entries = this.entries(course, doc, section);
    const candidateByRoot = new Map();
    for (const entry of entries.filter((c) => c.questionId)) {
      if (!candidateByRoot.has(entry.questionId))
        candidateByRoot.set(entry.questionId, []);
      candidateByRoot.get(entry.questionId).push(entry.key);
    }
    const allQuestions = new Map(
      this.store.questions(course).map((q) => [q.id, q]),
    );
    const done = new Set();
    for (const event of this.store.events(course)) {
      if (
        !["correct", "wrong"].includes(event.result) ||
        event.conflict ||
        !event.answer
      )
        continue;
      const q = allQuestions.get(event.question);
      for (const key of candidateByRoot.get(q?.parent || event.question) || [])
        done.add(key);
    }
    const sessions = this.store.list("sessions", course).filter((s) =>
      s.sourceContext
        ? s.sourceContext.document === doc.id &&
          (!section || s.sourceContext.section === section)
        : s.questions.length > 0 &&
          s.questions.every((id) => {
            const q = allQuestions.get(id);
            return candidateByRoot.has(q?.parent || id);
          }),
    );
    const active = sessions.find((s) => s.status === "active");
    return {
      total: entries.length,
      ready: entries.filter((c) => c.ready).length,
      held: entries.filter((c) => !c.ready).length,
      completed: entries.filter((c) => done.has(c.key)).length,
      completedKeys: [...done],
      active: active
        ? {
            id: active.id,
            total: active.questions.length,
            answered: active.questions.filter((id) => active.drafts[id]?.answer)
              .length,
          }
        : null,
    };
  }
  catalog(course) {
    return this.documents
      .catalog(course)
      .map((publicDoc) => {
        const doc = this.documents.get(course, publicDoc.id);
        return {
          ...publicDoc,
          ...materialInfo(doc),
          progress: this.progress(course, doc),
        };
      })
      .sort(
        (a, b) =>
          [
            "chapter",
            "monthly",
            "mock",
            "guide",
            "answers",
            "other",
            "support",
          ].indexOf(a.kind) -
            [
              "chapter",
              "monthly",
              "mock",
              "guide",
              "answers",
              "other",
              "support",
            ].indexOf(b.kind) ||
          (a.chapterStart || 0) - (b.chapterStart || 0) ||
          a.title.localeCompare(b.title, "zh-CN", { numeric: true }),
      );
  }
  detail(course, id, section = "") {
    const doc = this.documents.get(course, id);
    const sections = [
      ...new Set((doc.candidates || []).map((c) => c.section).filter(Boolean)),
    ];
    requireValue(
      !section || sections.includes(section),
      "找不到这一卷，请重新选择。",
      404,
    );
    return {
      ...this.documents.detail(course, id),
      ...materialInfo(doc),
      candidates: this.entries(course, doc, section),
      sections: sections.map((value) => ({
        value,
        title: `第${value}套`,
        progress: this.progress(course, doc, value),
      })),
      selectedSection: section,
      progress: this.progress(course, doc, section),
    };
  }
  start(course, id, input = {}) {
    const doc = this.documents.get(course, id);
    const section = String(input.section || "");
    const strategy = input.strategy || "quick";
    requireValue(
      ["quick", "whole", "resume"].includes(strategy),
      "请选择先练几题、整卷练习或继续上次。",
    );
    requireValue(
      !section || (doc.candidates || []).some((c) => c.section === section),
      "找不到这一卷，请重新选择。",
      404,
    );
    const progress = this.progress(course, doc, section);
    if (progress.active)
      return this.study.sessionPublic(
        this.study.session(progress.active.id, course),
      );
    requireValue(
      strategy !== "resume",
      "这份资料没有未完成的练习，可以先练几题。",
    );
    let entries = this.entries(course, doc, section);
    if (input.key) entries = entries.filter((c) => c.key === input.key);
    if (strategy === "whole")
      requireValue(
        entries.length > 0 && entries.every((c) => c.ready),
        "这份资料有题目需要先核对。你可以先练可用的题目，或完成核对后再整卷练习。",
      );
    entries = entries.filter((c) => c.ready);
    if (strategy === "quick") {
      const done = new Set(progress.completedKeys);
      entries = [
        ...entries.filter((c) => !done.has(c.key)),
        ...entries.filter((c) => done.has(c.key)),
      ].slice(0, input.key ? 1 : 5);
    }
    requireValue(
      entries.length,
      "暂时没有可以练习的题目，请先对照原资料核对。",
    );
    requireValue(
      entries.length <= 500,
      "这份资料题目较多，请先选择其中一套试卷。",
    );
    return this.study.startSession(
      course,
      { mode: "practice", ids: entries.map((c) => c.questionId) },
      {
        document: id,
        title: materialInfo(doc).title,
        section,
        strategy,
        entries: entries.map((c) => ({
          key: c.key,
          questionId: c.questionId,
          originalNumber: c.originalNumber,
          page: c.page,
          section: c.section || "",
          source: c.source || this.store.question(course, c.questionId)?.source,
        })),
      },
    );
  }
  review(course, id, key) {
    const doc = this.documents.get(course, id);
    const candidate = (doc.candidates || []).find((c) => c.key === key);
    requireValue(candidate, "找不到这道题，请返回资料重新选择。", 404);
    const q = candidate.questionId
      ? this.store.question(course, candidate.questionId)
      : doc.sourceQuestions?.find((q) => q.key === key);
    requireValue(q, "找不到这道题。", 404);
    return {
      ...q,
      quality: candidate.questionId
        ? inspectQuestion(q)
        : { state: "held", blocked: true, reasons: candidate.reviewReasons },
      document: id,
      page: candidate.page,
      candidateKey: key,
    };
  }
  confirmCandidate(course, id, input) {
    const doc = this.documents.get(course, id);
    const candidate = (doc.candidates || []).find((c) => c.key === input.key);
    requireValue(candidate, "找不到这道题，请返回资料重新选择。", 404);
    const question = validateQuestion({
      ...input.question,
      sourceFile: id,
      sourcePage: candidate.page,
    });
    let questionId = candidate.questionId;
    if (questionId) this.study.verify(course, questionId, question);
    else {
      const same = this.store
        .questions(course)
        .find(
          (q) =>
            !q.pending &&
            q.verified &&
            exactQuestionKey(q) === exactQuestionKey(question),
        );
      if (same) {
        requireValue(
          same.answer === question.answer,
          "已有同题参考答案不同，请先核对已有记录。",
        );
        questionId = same.id;
      } else questionId = this.study.importQuestions(course, [question]).ids[0];
      this.study.verify(course, questionId, question);
    }
    const updated = this.documents.get(course, id);
    updated.candidates = updated.candidates.map((c) =>
      c.key === input.key
        ? {
            ...c,
            stem: question.stem,
            options: question.options,
            source: question.source,
            questionType: question.questionType,
            questionId,
            status: "imported",
            reviewReasons: [],
          }
        : c,
    );
    updated.importedCount = updated.candidates.filter(
      (c) => c.questionId,
    ).length;
    this.store.put("documents", updated);
    return { questionId };
  }
  setQuality(course, id, input) {
    const original = this.store.question(course, id);
    requireValue(original, "找不到这道题。", 404);
    requireValue(
      ["hold", "confirm"].includes(input.action),
      "请选择标记疑问或确认无误。",
    );
    const root = original.parent || original.id;
    const quality = {
      state: input.action === "hold" ? "held" : "checked",
      reason: String(input.reason || "").slice(0, 300),
      at: new Date().toISOString(),
    };
    const q = this.store.question(course, root) || original;
    if (input.action === "confirm") {
      requireValue(
        !inspectQuestion({ ...q, quality }).blocked,
        "题目或选项仍不完整，请先修改内容。",
      );
      return this.study.verify(course, q.id, q).quality;
    }
    this.store.transaction(() => {
      for (const item of this.store
        .questions(course)
        .filter((q) => q.id === root || (q.parent === root && q.pending))) {
        this.store.putQuestion(
          course,
          {
            ...item,
            quality,
            override:
              item.origin === "archive"
                ? { ...item.override, quality }
                : item.override,
          },
          item.origin,
        );
      }
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return inspectQuestion(
      this.store.question(course, root) || this.store.question(course, id),
    );
  }

  removeDocument(course, id) {
    const doc = this.documents.get(course, id);
    const removed = this.documents.delete(course, id);
    const roots = new Set(
      (doc.candidates || []).map((c) => c.questionId).filter(Boolean),
    );
    for (const q of this.store
      .questions(course)
      .filter((q) => (q.sourceRefs || []).some((ref) => ref.document === id)))
      roots.add(q.parent || q.id);
    this.store.transaction(() => {
      for (const root of roots) {
        const original = this.store.question(course, root);
        if (!original) continue;
        const refs = (original.sourceRefs || []).filter(
          (ref) => ref.document !== id,
        );
        const stillSourced =
          refs.length > 0 ||
          original.origin === "archive" ||
          original.archiveRefs?.length;
        const quality = stillSourced
          ? original.quality
          : {
              state: "held",
              reason: "原资料已删除，题目保留在学习记录中，不再推荐练习。",
              at: new Date().toISOString(),
            };
        const source =
          refs[0]?.source ||
          (stillSourced
            ? original.source
            : `《${doc.name}》已删除（题目记录保留）`);
        for (const q of this.store
          .questions(course)
          .filter((q) => q.id === root || q.parent === root)) {
          this.store.putQuestion(
            course,
            {
              ...q,
              source,
              sourceRefs: refs,
              sourceFile:
                refs[0]?.document || (stillSourced ? q.sourceFile : null),
              sourcePage: refs[0]?.page || (stillSourced ? q.sourcePage : null),
              quality,
              override:
                q.origin === "archive"
                  ? { ...q.override, source, sourceRefs: refs, quality }
                  : q.override,
            },
            q.origin,
          );
        }
      }
      for (const batch of this.store.list("imports", course)) {
        let changed = false;
        for (const item of batch.files) {
          if (item.document === id) {
            item.document = null;
            item.status = "cancelled";
            item.error = "资料已删除。";
            changed = true;
          }
          if (item.answerDocument === id) {
            item.answerDocument = null;
            if (item.document) {
              item.status = "review";
              item.error = "对应的答案资料已删除，请重新配对。";
            }
            changed = true;
          }
        }
        if (changed) this.store.put("imports", batch);
      }
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return { ...removed, retainedQuestions: roots.size };
  }
}
