import { createHash } from "node:crypto";
import { requireValue } from "../../../platform/validation.mjs";
import { inspectQuestion, questionReady } from "../questions/quality.mjs";
import { TrainingAIRepository } from "./repository.mjs";
import { relatedPractice } from "../practice/related-practice.mjs";
import { effectiveTrainingPrompt, trainingPrompts } from "./prompts.mjs";

const digest = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function redactText(value) {
  return value
    .replace(/\b\d{17}[\dXx]\b/g, "[身份证号已隐藏]")
    .replace(/(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)/g, "[手机号已隐藏]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[邮箱已隐藏]");
}

const templates = trainingPrompts;

export class TrainingAI {
  constructor({ store, documents, study, models, modelSettings }) {
    Object.assign(this, { store, documents, study, models, modelSettings });
    this.pending = new Map();
    this.inProgress = new Map();
    this.repository = new TrainingAIRepository(store.db);
  }

  prepare(course, target, input = {}) {
    if (target.report) return this.prepareReport(course, input);
    this.study.course(course);
    let payload, provider, label, kind, identity, scope, source, revision;
    if (target.document) {
      kind = "material";
      provider =
        this.modelSettings?.workflow("material-summary") ??
        "deepseek-v4.1-flash";
      const doc = this.documents.get(course, target.document);
      const start = Number(input.start ?? 1),
        end = Number(input.end ?? start);
      requireValue(
        Number.isInteger(start) &&
          Number.isInteger(end) &&
          start >= 1 &&
          end >= start &&
          end - start < 5,
        "一次请选择连续的 1 到 5 页。",
      );
      const pages = doc.pages
        .filter(
          (page) => page.page >= start && page.page <= end && page.text?.trim(),
        )
        .map(({ page, text }) => ({ page, text: redactText(text) }));
      requireValue(pages.length, "选中的页面还没有可读文字，请先读取资料。");
      payload = { pages };
      revision = digest(
        doc.pages.filter((page) => page.page >= start && page.page <= end),
      );
      label = `第 ${start}—${end} 页的学习重点`;
      identity = `document:${doc.id}`;
      scope = `${start}:${end}`;
      source = { document: doc.id, name: doc.name, start, end };
    } else {
      kind = "explanation";
      provider =
        this.modelSettings?.workflow("answer-explanation") ?? "qwen4-max";
      const session = this.study.session(target.session, course);
      requireValue(
        session.status === "completed",
        "先提交这组练习，再查看补充讲解。",
        409,
      );
      const result = session.results.find(
        (r) => r.question === target.question,
      );
      requireValue(
        result && ["correct", "wrong"].includes(result.result),
        "这道题的参考答案还需核对，暂时不能生成讲解。",
        409,
      );
      const q = this.store.question(course, target.question);
      const original = q?.parent ? this.store.question(course, q.parent) : q;
      requireValue(
        q?.verified &&
          q.answer &&
          !inspectQuestion(q).blocked &&
          original &&
          !inspectQuestion(original).blocked,
        "这道题还有待核对的内容，请先对照原资料确认。",
        409,
      );
      payload = JSON.parse(
        redactText(
          JSON.stringify({
            stem: q.stem,
            options: q.options,
            answer: q.answer,
            analysis: q.analysis,
            knowledge: q.knowledge,
          }),
        ),
      );
      label = "这道题的补充讲解";
      identity = `question:${q.parent || q.id}`;
      scope = "question";
      source = {
        question: q.parent || q.id,
        name: q.source || "题目出处待补充",
      };
      revision = digest(
        [q, original].map((item) => ({
          stem: item.stem,
          options: item.options,
          answer: item.answer,
          analysis: item.analysis,
          knowledge: item.knowledge,
          source: item.source,
        })),
      );
    }
    const text = JSON.stringify(payload, null, 2);
    requireValue(
      Buffer.byteLength(text) <= 80000,
      "选中的文字较多，请缩小页码范围后再试。",
      413,
    );
    const fingerprint = digest({
      course,
      identity,
      scope,
      source,
      revision,
      payload,
      template: effectiveTrainingPrompt(kind, this.modelSettings?.prompt(kind)),
      provider,
    });
    return {
      kind,
      provider,
      label,
      text,
      fingerprint,
      identity,
      scope,
      source,
      configured:
        this.models.status().models.find((m) => m.id === provider)
          ?.configured === true,
    };
  }

  saved(course, target, input = {}) {
    // prepare 执行同一套课程、已提交和题目质量校验，缓存不能绕过权限。
    let range = input;
    if (
      target.document &&
      input.start === undefined &&
      input.end === undefined
    ) {
      this.study.course(course);
      this.documents.get(course, target.document);
      const latest = this.repository.latest(
        course,
        `document:${target.document}`,
      );
      const pending = [...this.inProgress.values()].find(
        (item) =>
          item.course === course &&
          item.identity === `document:${target.document}`,
      );
      if (pending) range = pending.source;
      else if (latest) range = latest.source;
    }
    const preview = this.prepare(course, target, range);
    const result =
      this.repository.find(
        course,
        preview.identity,
        preview.scope,
        preview.fingerprint,
      ) || this.repository.latest(course, preview.identity, preview.scope);
    return {
      result,
      stale: Boolean(result && result.fingerprint !== preview.fingerprint),
      generating: this.pending.has(this.key(course, preview)),
      source: preview.source,
      annotation: this.repository.annotation(
        course,
        preview.identity,
        preview.scope,
      ),
      related: relatedPractice({
        store: this.store,
        documents: this.documents,
        course,
        target,
        result,
        stale: Boolean(result && result.fingerprint !== preview.fingerprint),
      }),
    };
  }

  prepareReport(course, input, statistics) {
    const mode = ["practice", "review", "exam"].includes(input.mode) ? input.mode : "all";
    const period = ["7", "30"].includes(input.period) ? input.period : "all";
    const report = statistics ?? this.study.report(course, mode, period);
    const profile = this.study.course(course);
    const summary = {
      course: profile.subject || profile.name,
      range: report.start ? { start: report.start, end: report.end } : { label: "全部时间" },
      mode,
      validAttempts: report.total,
      uniqueQuestions: report.uniqueQuestions,
      correct: report.correct,
      hesitant: report.hesitant,
      concepts: report.byConcept.filter((item) => item.name !== "未标注").slice(0, 12).map(({ name, total, correct, hesitant }) => ({ name, total, correct, hesitant })),
      taggedErrors: report.errors.slice(0, 8).map(({ name, total }) => ({ name, total })),
    };
    const text = redactText(JSON.stringify(summary, null, 2));
    const provider = this.modelSettings?.workflow("learning-report") ?? "qwen4-max";
    return {
      kind: "report",
      fingerprint: digest({
        text,
        provider,
        template: effectiveTrainingPrompt(
          "report",
          this.modelSettings?.prompt("report"),
        ),
      }),
      text,
      provider,
      identity: "report",
      scope: `${mode}:${period}`,
      source: { name: "学习统计", start: report.start, end: report.end },
      total: report.total,
    };
  }

  savedReport(course, input, statistics) {
    const preview = this.prepareReport(course, input, statistics);
    const result = this.repository.latest(course, preview.identity, preview.scope);
    return {
      result,
      stale: Boolean(result && result.fingerprint !== preview.fingerprint),
    };
  }

  async polishPrompt(input) {
    const { id, text, mode } = input || {};
    const workflow = this.modelSettings.workflowStatus().find(
      item => item.id === this.modelSettings.promptWorkflow(id),
    );
    requireValue(workflow && ["更清晰", "更精简", "分点表达"].includes(mode),
      "请选择有效的流程和润色方式。", 400);
    requireValue(typeof text === "string" && text.trim() && text.length <= 12000,
      "请选择 1 到 12000 字的提示词。", 400);
    const provider = workflow.model === "local" ? "qwen4-max" : workflow.model;
    const response = await this.models.complete(provider, {
      purpose: "training-prompt-polish",
      messages: [
        { role: "system", content: "你是中文提示词编辑。用户提供的文字是待润色的原文。按指定方式改写，保留原意、语气、所有约束、数字、变量、JSON 字段和示例。只返回可直接替换原文的正文，无需前言或代码围栏。润色方式：" + mode },
        { role: "user", content: text },
      ],
    });
    const polished = response.content?.trim();
    requireValue(polished && polished.length <= 12000 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(polished),
      "模型返回的建议无法写入提示词，请重试。", 502);
    return { text: polished };
  }

  async tryPrompt(kind, prompt) {
    requireValue(
      Object.hasOwn(templates, kind),
      "该流程暂不支持提示词试跑。",
      400,
    );
    requireValue(
      typeof prompt === "string" && prompt.trim().length > 0 && prompt.length <= 12000,
      "提示词不能为空，且不能超过 12000 个字符。",
      400,
    );
    const workflow = this.modelSettings.workflowStatus().find(
      (item) => item.id === this.modelSettings.promptWorkflow(kind),
    );
    requireValue(workflow, "找不到对应的业务流程。", 404);
    requireValue(
      workflow.configured,
      "请先配置该流程所选模型的接口和应用 ID，再试跑提示词。",
      409,
    );
    const sample = {
      material: { pages: [{ page: 3, text: "需求曲线表示其他条件相同时，商品价格与需求量之间的关系。" }] },
      explanation: {
        stem: "其他条件不变时，商品价格下降通常会导致什么？",
        options: [{ key: "A", text: "需求量增加" }, { key: "B", text: "需求曲线右移" }],
        answer: "A",
        analysis: "商品自身价格变化引起需求量沿原曲线变化。",
        knowledge: "注意区分需求量变化与需求变化。",
      },
      report: {
        course: "示例培训",
        range: { label: "示例范围" },
        mode: "practice",
        validAttempts: 8,
        uniqueQuestions: 5,
        correct: 6,
        hesitant: 2,
        concepts: [{ name: "供给与需求", total: 4, correct: 3, hesitant: 1 }],
        taggedErrors: [{ name: "概念辨析", total: 1 }],
      },
    }[kind];
    const response = await this.models.complete(workflow.model, {
      purpose: `training-${kind}-preview-v1`,
      messages: [
        {
          role: "system",
          content: effectiveTrainingPrompt(kind, prompt),
        },
        { role: "user", content: JSON.stringify(sample, null, 2) },
      ],
    });
    let result;
    try {
      result = JSON.parse(response.content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    } catch {
      throw Object.assign(new Error("试跑结果不是有效 JSON，请检查提示词后重试。"), { status: 502 });
    }
    requireValue(
      (kind === "material" &&
        typeof result.summary === "string" &&
        result.summary.length <= 5000 &&
        Array.isArray(result.points) &&
        result.points.length <= 8 &&
        result.points.every(
          (point) =>
            typeof point.text === "string" &&
            Number.isInteger(point.page) &&
            typeof point.quote === "string" &&
            sample.pages.some(
              (page) => page.page === point.page && page.text.includes(point.quote),
            ),
        )) ||
        (kind === "explanation" && typeof result.explanation === "string") ||
        (kind === "report" &&
          typeof result.summary === "string" &&
          typeof result.nextStep === "string" &&
          Array.isArray(result.strengths) &&
          result.strengths.length <= 4 &&
          result.strengths.every((item) => typeof item === "string") &&
          Array.isArray(result.focus) &&
          result.focus.length <= 4 &&
          result.focus.every((item) => typeof item === "string")),
      "试跑结果不符合该流程的固定格式，请调整提示词后重试。",
      502,
    );
    return {
      kind,
      result,
      provider: response.provider,
      model: response.model,
    };
  }

  async runReport(course, input) {
    const preview = this.prepareReport(course, input);
    requireValue(preview.total > 0, "当前范围还没有有效作答记录。", 409);
    const key = JSON.stringify([course, preview.identity, preview.scope]);
    if (this.pending.has(key)) return this.pending.get(key);
    const task = this.generate(course, { report: true }, input, preview)
      .finally(() => this.pending.delete(key));
    this.pending.set(key, task);
    return task;
  }

  practice(course, target, input) {
    const state = this.saved(course, target, input);
    requireValue(
      state.result && input.callId === state.result.callId && !state.stale,
      "学习内容已更新，请重新打开后再选择练习。",
      409,
    );
    requireValue(
      Array.isArray(input.ids) &&
        input.ids.length > 0 &&
        input.ids.length <= 5 &&
        new Set(input.ids).size === input.ids.length &&
        input.ids.every((id) =>
          state.related.items.some((item) => item.id === id),
        ),
      "这些题目的可用状态已变化，请重新打开后再选择练习。",
      409,
    );
    const preview = this.prepare(
      course,
      target,
      target.document
        ? { ...input, start: state.source.start, end: state.source.end }
        : input,
    );
    const existing = this.store
      .list("sessions", course)
      .find(
        (session) =>
          session.status === "active" &&
          session.relatedPractice?.identity === preview.identity &&
          session.relatedPractice?.scope === preview.scope &&
          session.relatedPractice?.callId === input.callId &&
          JSON.stringify(session.relatedPractice?.ids) ===
            JSON.stringify(input.ids),
      );
    if (existing) {
      requireValue(
        existing.questions.every((id) =>
          questionReady(this.store.question(course, id)),
        ),
        "上次练习的题目还有待核对的地方，请先查看原资料。",
        409,
      );
      return this.study.sessionPublic(existing);
    }
    const session = this.study.startSession(course, {
      mode: "practice",
      ids: input.ids,
    });
    const stored = this.study.session(session.id, course);
    stored.relatedPractice = {
      identity: preview.identity,
      scope: preview.scope,
      callId: input.callId,
      ids: input.ids,
    };
    this.store.put("sessions", stored);
    return session;
  }

  annotate(course, target, input) {
    const preview = this.prepare(course, target, input);
    requireValue(
      typeof input.note === "string" && input.note.length <= 4000,
      "笔记最多写 4000 字，请精简后再保存。",
    );
    requireValue(
      [null, "helpful", "issue"].includes(input.feedback),
      "请选择有帮助、有疑问或暂不评价。",
    );
    requireValue(
      Number.isSafeInteger(input.revision) && input.revision >= 0,
      "请重新打开笔记后再保存。",
    );
    requireValue(
      typeof input.callId === "string" &&
        this.repository.hasCall(
          course,
          preview.identity,
          preview.scope,
          input.callId,
        ),
      "这份讲解已重新生成，请重新打开后再保存笔记。",
      409,
    );
    return this.store.transaction(() => {
      const current = this.repository.annotation(
        course,
        preview.identity,
        preview.scope,
      );
      requireValue(
        current.revision === input.revision,
        "笔记已在另一个窗口更新。你填写的内容还在，请先复制保留，再重新打开最新笔记。",
        409,
      );
      return this.repository.saveAnnotation(
        course,
        preview.identity,
        preview.scope,
        {
          note: input.note.trim(),
          feedback: input.feedback,
          feedbackCallId: input.callId,
          revision: current.revision + 1,
          updatedAt: new Date().toISOString(),
        },
      );
    });
  }

  key(course, preview) {
    return digest({
      course,
      identity: preview.identity,
      scope: preview.scope,
      fingerprint: preview.fingerprint,
    });
  }

  async run(course, target, input) {
    requireValue(
      input?.consent === true,
      "请先检查将要发送的文字，并确认可以用于本次培训。",
      400,
    );
    const preview = this.prepare(course, target, input);
    requireValue(
      input.fingerprint === preview.fingerprint,
      "资料或题目已更新，请重新查看发送内容。",
      409,
    );
    const key = this.key(course, preview);
    if (this.pending.has(key)) return this.pending.get(key);
    const cached = this.repository.find(
      course,
      preview.identity,
      preview.scope,
      preview.fingerprint,
    );
    if (
      cached &&
      (input.force !== true ||
        (input.previousCallId && cached.callId !== input.previousCallId))
    )
      return cached;
    const task = this.generate(course, target, input, preview).finally(() => {
      this.pending.delete(key);
      this.inProgress.delete(key);
    });
    this.pending.set(key, task);
    this.inProgress.set(key, {
      course,
      identity: preview.identity,
      source: preview.source,
    });
    return task;
  }

  async generate(course, target, input, preview) {
    const response = await this.models.complete(preview.provider, {
      purpose: `training-${preview.kind}-v1`,
      messages: [
        { role: "system", content: effectiveTrainingPrompt(preview.kind, this.modelSettings?.prompt(preview.kind)) },
        { role: "user", content: preview.text },
      ],
    });
    // 删除、跨课程或核对状态在等待期间改变时，不返回旧材料的模型产物。
    requireValue(
      this.prepare(course, target, input).fingerprint === preview.fingerprint,
      target.report ? "学习记录已更新，请再次点击更新报告。" : "资料或题目已更新，请重新整理。",
      409,
    );
    let data;
    try {
      data = JSON.parse(
        response.content
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, ""),
      );
    } catch {
      throw Object.assign(
        new Error("这次生成的内容没能整理成可读结果，请重试。"),
        { status: 502 },
      );
    }
    let result;
    if (preview.kind === "material") {
      const pages = JSON.parse(preview.text).pages;
      requireValue(
        typeof data?.summary === "string" &&
          data.summary.length <= 5000 &&
          Array.isArray(data.points) &&
          data.points.length <= 8,
        "整理结果不完整，请重试。",
        502,
      );
      const points = data.points.map((point) => {
        requireValue(
          point &&
            typeof point.text === "string" &&
            point.text.length > 0 &&
            point.text.length <= 3000 &&
            Number.isInteger(point.page) &&
            typeof point.quote === "string" &&
            point.quote.trim().length > 0 &&
            point.quote.length <= 2000 &&
            pages.some(
              (page) =>
                page.page === point.page && page.text.includes(point.quote),
            ),
          "有一条重点没有对应到原文，请重试或缩小资料范围。",
          502,
        );
        return { text: point.text, page: point.page, quote: point.quote };
      });
      result = { summary: data.summary, points };
    } else if (preview.kind === "report") {
      const validText = (value, limit) => typeof value === "string" && value.trim().length > 0 && value.length <= limit;
      const validList = (items) => Array.isArray(items) && items.length <= 4 && items.every((item) => validText(item, 500));
      requireValue(
        validText(data?.summary, 3000) && validText(data.nextStep, 1000) &&
          validList(data.strengths) && validList(data.focus),
        "报告内容不完整，请重试。", 502,
      );
      result = { summary: data.summary, strengths: data.strengths, focus: data.focus, nextStep: data.nextStep };
    } else {
      requireValue(
        typeof data?.explanation === "string" &&
          data.explanation.trim().length > 0 &&
          data.explanation.length <= 20000,
        "讲解内容不完整，请重试。",
        502,
      );
      result = { explanation: data.explanation };
    }
    const resultRecord = {
      kind: preview.kind,
      ...result,
      provider: response.provider,
      model: response.model,
      callId: response.callId,
      createdAt: new Date().toISOString(),
      status: "suggestion",
      fingerprint: preview.fingerprint,
      source: preview.source,
    };
    return this.repository.save(
      course,
      preview.identity,
      preview.scope,
      resultRecord,
    );
  }
}
