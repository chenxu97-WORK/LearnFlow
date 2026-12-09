import { randomUUID } from "node:crypto";
import { requireValue } from "../../../platform/validation.mjs";
import { publicQuestion } from "../questions/validation.mjs";
import { inspectQuestion, questionReady } from "../questions/quality.mjs";
import { normalizeAnswer, normalizeId, today } from "../archive/legacy.mjs";

export const methods = {
  practicePlan(course, requestedCount = 5, mode = "practice") {
    let ids = [];
    if (!ids.length) {
      if (mode === "review")
        ids = this.schedule(course)
          .filter((q) => q.eligible && q.dueNow)
          .slice(0, requestedCount)
          .map((q) => q.question);
      else {
        const used = new Set(
          this.store
            .events(course)
            .map(
              (event) =>
                this.store.question(course, event.question)?.parent ||
                event.question,
            ),
        );
        const covered = new Set(
          this.store
            .events(course)
            .map((event) => `${event.concept}|${event.ability}`),
        );
        let questions = this.store
          .questions(course)
          .filter(
            (q) =>
              questionReady(q) &&
              q.origin === "bank" &&
              (mode === "exam" || !used.has(q.id)),
          );
        if (mode !== "exam") {
          const concepts = new Set();
          questions = questions.filter((q) => {
            const key = `${q.concept}|${q.ability}`;
            if (covered.has(key) || concepts.has(key)) return false;
            concepts.add(key);
            return true;
          });
        }
        const due = this.schedule(course).filter((q) => q.eligible && q.dueNow);
        ids = questions
          .slice(
            0,
            mode === "exam" ? requestedCount : Math.max(0, requestedCount - 1),
          )
          .map((q) => q.id);
        if (mode !== "exam" && due.length && ids.length < requestedCount)
          ids.push(due[0].question);
        if (ids.length < requestedCount)
          ids.push(
            ...questions.slice(ids.length, requestedCount).map((q) => q.id),
          );
      }
    }

    if (!ids.length && mode !== "review") {
      const roots = new Set();
      const scheduled = this.schedule(course)
        .filter((q) => q.eligible)
        .map((q) => q.question);
      const available = this.store
        .questions(course)
        .filter(
          (q) =>
            questionReady(q) &&
            !q.pending &&
            !q.conflict &&
            q.result !== "abnormal",
        );
      const candidates = [
        ...scheduled.map((id) => this.store.question(course, id)),
        ...available,
      ];
      for (const q of candidates) {
        if (!q) continue;
        const key = q.parent || q.id;
        if (roots.has(key)) continue;
        roots.add(key);
        ids.push(q.id);
        if (ids.length >= requestedCount) break;
      }
    }
    ids = [...new Set(ids)].slice(0, requestedCount);
    const practiced = new Set(
      this.store
        .events(course)
        .map(
          (event) =>
            this.store.question(course, event.question)?.parent ||
            event.question,
        ),
    );
    const reviewCount = ids.filter((id) => {
      const q = this.store.question(course, id);
      return q.origin !== "bank" || practiced.has(q.parent || id);
    }).length;
    return { ids, count: ids.length, reviewCount };
  },

  startSession(course, input, sourceContext = null) {
    this.course(course);
    const mode = input.mode || "practice";
    requireValue(
      ["practice", "review", "exam"].includes(mode),
      "暂时不能开始这种练习，请返回上一页重新选择。",
    );
    let ids = Array.isArray(input.ids) ? [...new Set(input.ids)] : [];
    const requestedCount = Math.min(100, Math.max(1, Number(input.count) || 5));
    if (!ids.length) ids = this.practicePlan(course, requestedCount, mode).ids;
    ids = [...new Set(ids)].slice(0, sourceContext ? 500 : 100);
    requireValue(
      ids.length,
      "现在还没有可以直接练的题目。你可以先添加学习资料，或到“测试题库”里看看已有题目。",
    );
    const originals = ids.map((id) => this.store.question(course, id));
    requireValue(
      originals.every(Boolean),
      "找不到这道题，回到“测试题库”页面再选一次。",
    );
    requireValue(
      originals.every((q) => q.complete && !inspectQuestion(q).blocked),
      "选中的题目有内容缺失或待核对的地方，暂时不能练。请先对照原资料确认。",
    );
    requireValue(
      mode !== "exam" || originals.every((q) => q.verified && q.answer),
      "模拟考试需要有参考答案的题目。先补上答案，或先做普通练习。",
    );
    if (mode === "review") {
      requireValue(originals.every((q) => {
        const source = q.parent ? this.store.question(course, q.parent) : q;
        return source?.complete && !inspectQuestion(source).blocked;
      }), "这道题的题源需要核对，暂时不能复习。");
    }
    const minutes = Math.min(240, Math.max(1, Number(input.minutes) || 30));
    const sessionOriginals = sourceContext
      ? sourceContext.entries.map((entry) =>
          this.store.question(course, entry.questionId),
        )
      : originals;
    const result = this.store.transaction(() => {
      const numbers = this.store.nextNumbers(course);
      const newIds = sessionOriginals.map((q, i) => {
        const copy = {
          ...q,
          ...(sourceContext
            ? {
                source: sourceContext.entries[i].source || q.source,
                sourceFile: sourceContext.document,
                sourcePage: sourceContext.entries[i].page,
              }
            : {}),
          id: normalizeId(`T${numbers.question + i}`),
          parent: q.parent || q.id,
          batch: numbers.batch,
          origin: "native",
          pending: true,
          status: "pending",
          date: today(),
          file: null,
          raw: undefined,
          user: "",
          result: null,
        };
        this.store.putQuestion(course, copy);
        return copy.id;
      });
      const session = {
        id: randomUUID(),
        course,
        mode,
        questions: newIds,
        batch: numbers.batch,
        createdAt: new Date().toISOString(),
        status: "active",
        drafts: {},
        results: [],
        ...(sourceContext ? { sourceContext } : {}),
        expiresAt:
          mode === "exam"
            ? new Date(Date.now() + minutes * 60000).toISOString()
            : null,
      };
      this.store.put("sessions", session);
      this.store.putBatch(course, {
        number: numbers.batch,
        questions: newIds,
        sessionId: session.id,
        date: today(),
        mode,
      });
      this.store.markDirty(course);
      return session;
    });
    this.store.materialize(course);
    return this.sessionPublic(result);
  },

  sessionPublic(session) {
    return {
      ...session,
      questions: session.questions.map((id) =>
        publicQuestion(this.store.question(session.course, id)),
      ),
      results:
        session.status === "completed"
          ? session.results.map((r) => this.resultPublic(session.course, r))
          : [],
      serverTime: new Date().toISOString(),
    };
  },

  session(id, course) {
    const s = this.store.get("sessions", id);
    requireValue(
      s && s.course === course,
      "找不到这组练习，请回到首页重新开始。",
      404,
    );
    return s;
  },

  validateDraft(session, id, value) {
    requireValue(session.questions.includes(id), "该题不属于此练习");
    const q = this.store.question(session.course, id);
    requireValue(
      typeof value.answer === "string" &&
        /^[A-Ha-h\s,，、?？]*$/.test(value.answer),
      "请选择题目里的选项。",
    );
    const answer = normalizeAnswer(value.answer);
    requireValue(
      !["single", "judgment"].includes(q.questionType) || answer.length <= 1,
      "这道题只能选一个答案。",
    );
    requireValue(
      [...answer].every((k) => q.options.some((o) => o.key === k)),
      "你选的答案里有题目没有的选项，请检查一下。",
    );
    requireValue(
      !value.rating || [2, 3, 4].includes(Number(value.rating)),
      "请检查这题的作答。",
    );
    return {
      answer,
      hesitant: Boolean(value.hesitant),
      reason: String(value.reason || "").slice(0, 300),
      rating: Number(value.rating) || null,
    };
  },

  saveDraft(course, id, drafts, position) {
    const session = this.session(id, course);
    requireValue(session.status === "active", "练习已经提交");
    requireValue(
      !session.expiresAt || Date.now() < Date.parse(session.expiresAt),
      "模拟已到时，请提交当前保存的答案",
    );
    for (const [qid, value] of Object.entries(drafts || {}))
      session.drafts[qid] = this.validateDraft(session, qid, value);
    if (
      Number.isInteger(position) &&
      position >= 0 &&
      position < session.questions.length
    )
      session.position = position;
    return this.store.put("sessions", session).id;
  },

  completeSession(course, id, drafts = null) {
    const session = this.session(id, course);
    if (session.status === "completed") {
      if (this.store.setting(`dirty:${course}`)) this.store.materialize(course);
      return this.sessionPublic(session);
    }
    const now = Date.now();
    const expired = session.expiresAt && now >= Date.parse(session.expiresAt);
    if (drafts && !expired)
      for (const [qid, value] of Object.entries(drafts))
        session.drafts[qid] = this.validateDraft(session, qid, value);
    this.store.transaction(() => {
      const previousEvents = session.mode === "review" ? this.store.events(course) : null;
      for (const qid of session.questions) {
        const q = this.store.question(course, qid);
        const draft = session.drafts[qid] || {
          answer: "",
          hesitant: false,
          reason: "",
        };
        const result =
          q.verified && q.answer && !inspectQuestion(q).blocked
            ? draft.answer === q.answer
              ? "correct"
              : "wrong"
            : "ungraded";
        const event = {
          id: `session:${id}:${qid}`,
          course,
          question: qid,
          origin: "app",
          at: new Date(now).toISOString(),
          answer: draft.answer,
          result,
          hesitant: draft.hesitant,
          expected: q.verified && !inspectQuestion(q).blocked ? q.answer : "",
          errorReason: draft.reason,
          rating: draft.rating,
          ability: q.ability,
          concept: q.concept || "未标注",
          chapter: q.chapter || "未标注",
          mode: session.mode,
          batch: session.batch,
          complete: true,
          session: id,
        };
        this.store.putEvent(event);
        session.results.push(event);
        this.store.putQuestion(course, {
          ...q,
          pending: result === "ungraded",
          status: result === "ungraded" ? "awaiting-grade" : "graded",
        });
      }
      session.status = "completed";
      session.completedAt = new Date(now).toISOString();
      session.expired = Boolean(expired);
      if (session.mode === "review") session.reviewRecap = this.reviewRecap(session, previousEvents);
      this.store.put("sessions", session);
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return this.sessionPublic(session);
  },

  resultPublic(course, event) {
    const q = this.store.question(course, event.question);
    return {
      question: event.question,
      answer: event.answer,
      result: event.result,
      hesitant: event.hesitant,
      expected: event.result === "ungraded" ? "" : q.answer,
      analysis: event.result === "ungraded" ? "" : q.analysis,
      knowledge: event.result === "ungraded" ? "" : q.knowledge,
      source: q.source,
      errorReason: event.errorReason,
    };
  },

  reflect(course, sessionId, input) {
    const session = this.session(sessionId, course);
    requireValue(
      session.status === "completed",
      "先完成这组练习，再添加复习提醒。",
    );
    const event = session.results.find((e) => e.question === input.question);
    requireValue(
      event && ["correct", "wrong"].includes(event.result),
      "该作答还不能记录错因",
    );
    requireValue(
      typeof input.errorReason === "string" && input.errorReason.length <= 300,
      "错因最多 300 字",
    );
    event.errorReason = input.errorReason.trim();
    if (input.rating) {
      requireValue(
        [2, 3, 4].includes(Number(input.rating)),
        "请检查这题的作答。",
      );
      event.rating = Number(input.rating);
    }
    this.store.transaction(() => {
      this.store.putEvent(event);
      this.store.put("sessions", session);
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return this.resultPublic(course, event);
  },
};
