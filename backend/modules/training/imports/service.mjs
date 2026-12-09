import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { requireValue } from "../../../platform/validation.mjs";
import { parseSourcePaper, readSourceAnswers } from "../questions/source-paper.mjs";
import { organizePaper } from "./question-bank.mjs";
import { questionReady } from "../questions/quality.mjs";

const formats = new Set([
  ".pdf",
  ".txt",
  ".md",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);
const terminal = new Set([
  "ready",
  "review",
  "duplicate",
  "failed",
  "rejected",
  "cancelled",
]);
const baseName = (name) =>
  name
    .replace(/\.[^.]+$/, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /【word】|参考答案|答案与解析|答案解析|参考|答案|解析|试卷|习题|练习|试题|测试|[\s\p{P}]/gu,
      "",
    );
const sourceTitle = (document) =>
  baseName(
    (document.pages?.[0]?.text || "")
      .split("\n")
      .filter((line) => line.trim())
      .slice(0, 4)
      .find((line) => /卷|习题|练习|测试/.test(line) && line.length <= 80) || "",
  );
function matchesAnswer(paper, answer) {
  const title = sourceTitle(paper);
  const answerTitle = sourceTitle(answer);
  const name = baseName(paper.name);
  if (title && answerTitle) return title === answerTitle;
  return Boolean(name && name === baseName(answer.name));
}
export class Imports {
  constructor(store, documents, { models, modelSettings } = {}) {
    this.store = store;
    this.documents = documents;
    this.models = models;
    this.modelSettings = modelSettings;
    this.task = null;
    this.closing = false;
    for (const course of store.courses())
      for (const batch of store.list("imports", course.id)) {
        let changed = false;
        for (const file of batch.files)
          if (["reading", "organizing", "saving"].includes(file.status)) {
            file.status = file.document ? "queued" : "waiting";
            changed = true;
          }
        if (changed) store.put("imports", batch);
      }
    this.kick();
  }
  get(course, id) {
    const batch = this.store.get("imports", id);
    requireValue(
      batch && batch.course === course,
      "找不到这次添加记录，请回到资料页重试。",
      404,
    );
    return batch;
  }
  update(course, id, fileId, patch) {
    const batch = this.get(course, id);
    const file = batch.files.find((f) => f.id === fileId);
    requireValue(file, "找不到这份文件。", 404);
    Object.assign(file, patch);
    batch.updatedAt = new Date().toISOString();
    this.store.put("imports", batch);
    return file;
  }
  create(course, input) {
    requireValue(this.store.course(course), "请先选择科目。", 404);
    requireValue(
      Array.isArray(input.files) &&
        input.files.length > 0 &&
        input.files.length <= 50,
      "一次可以添加 1 到 50 份资料。",
    );
    const files = input.files.map((item) => {
      requireValue(
        typeof item.name === "string" &&
          item.name.length > 0 &&
          item.name.length < 200,
        "有一份文件的名称读不出来，请重新选择。",
      );
      const name = path.basename(item.name);
      const ext = path.extname(name).toLowerCase();
      const bytes = Number(item.bytes);
      const error = !formats.has(ext)
        ? "这种格式暂不支持，可以先转成 PDF 或文字文件。"
        : !Number.isSafeInteger(bytes) || bytes <= 0
          ? "这份文件是空的，请选择有内容的文件。"
          : bytes > 30 * 1024 * 1024
            ? "超过 30 MB，请拆分或压缩后再添加。"
            : "";
      return {
        id: randomUUID(),
        name,
        bytes: Number.isSafeInteger(bytes) ? bytes : 0,
        kind: ["guide", "paper", "answers"].includes(item.kind)
          ? item.kind
          : "auto",
        status: error ? "rejected" : "waiting",
        error,
        document: null,
      };
    });
    const batch = {
      id: randomUUID(),
      course,
      visual:
        this.modelSettings?.workflow("visual-import") === "qwen4-max" &&
        Boolean(this.models?.status().models.find((model) => model.id === "qwen4-max")?.configured),
      visualPrompt: this.modelSettings?.prompt?.("visual-import"),
      version: String(input.version || "").slice(0, 100),
      createdAt: new Date().toISOString(),
      stopped: false,
      files,
    };
    this.store.put("imports", batch);
    return this.public(batch);
  }
  public(batch) {
    const answerDocs = this.store
      .list("documents", batch.course)
      .filter((d) => d.category === "answers");
    const files = batch.files.map((file) => {
      const doc = file.document && this.store.get("documents", file.document);
      const job = file.job && this.store.get("jobs", file.job);
      let result = file.result;
      if (doc?.category === "paper") {
        const ready = (doc.candidates || []).filter(
          (c) =>
            c.questionId &&
            questionReady(this.store.question(batch.course, c.questionId)),
        ).length;
        result = {
          ...result,
          questions: (doc.candidates || []).length,
          ready,
          held: (doc.candidates || []).length - ready,
          issues: doc.parseIssues || [],
        };
      }
      return {
        ...file,
        status:
          file.status === "ready" && result?.held ? "review" : file.status,
        result,
        progress: file.status === "reading" ? job?.progress : null,
        pairOptions:
          doc?.category === "paper"
            ? answerDocs
                .filter((d) => d.id !== doc.id)
                .map((d) => ({
                  id: d.id,
                  name: d.name,
                  suggested:
                    baseName(d.name) === baseName(doc.name) &&
                    Boolean(baseName(doc.name)),
                }))
                .sort((a, b) => Number(b.suggested) - Number(a.suggested))
            : [],
      };
    });
    return {
      id: batch.id,
      course: batch.course,
      courseName:
        this.store.course(batch.course)?.subject ||
        this.store.course(batch.course)?.name,
      createdAt: batch.createdAt,
      stopped: batch.stopped,
      finished: files.every((f) => terminal.has(f.status)),
      files,
      counts: {
        total: files.length,
        finished: files.filter((f) => terminal.has(f.status)).length,
        saved: new Set(
          files
            .filter((f) => f.document && f.status !== "duplicate")
            .map((f) => f.document),
        ).size,
        ready: files
          .filter((f) => f.status !== "duplicate")
          .reduce((n, f) => n + (f.result?.ready || 0), 0),
        held: files
          .filter((f) => f.status !== "duplicate")
          .reduce((n, f) => n + (f.result?.held || 0), 0),
        duplicate: files.filter((f) => f.status === "duplicate").length,
        failed: files.filter((f) => ["failed", "rejected"].includes(f.status))
          .length,
      },
    };
  }
  list(course) {
    return this.store
      .list("imports", course)
      .filter(
        (batch, index) =>
          index < 30 || batch.files.some((file) => !terminal.has(file.status)),
      )
      .map((b) => this.public(b));
  }
  upload(course, id, fileId, bytes) {
    const batch = this.get(course, id);
    const file = batch.files.find((f) => f.id === fileId);
    requireValue(file, "找不到这份文件。", 404);
    if (file.document) return this.public(batch);
    requireValue(
      !batch.stopped && ["waiting", "failed"].includes(file.status),
      "这份文件已停止或不能继续添加，请重新开始。",
    );
    requireValue(
      Buffer.isBuffer(bytes) && bytes.length === file.bytes,
      "文件没有完整传过来，请重新选择这一份再试。",
    );
    this.update(course, id, fileId, { status: "saving", error: "" });
    try {
      const doc = this.documents.upload(
        course,
        { name: file.name, version: batch.version },
        bytes,
      );
      this.update(course, id, fileId, {
        document: doc.id,
        status: doc.duplicate ? "duplicate" : "queued",
        error: "",
      });
      this.kick();
      return this.public(this.get(course, id));
    } catch (error) {
      this.update(course, id, fileId, {
        status: "failed",
        error: error.message,
      });
      throw error;
    }
  }
  action(course, id, input) {
    const batch = this.get(course, id);
    const files = input.file
      ? batch.files.filter((f) => f.id === input.file)
      : batch.files;
    requireValue(files.length, "找不到这份文件。", 404);
    if (input.action === "stop") {
      if (!input.file) batch.stopped = true;
      for (const f of files)
        if (!terminal.has(f.status)) {
          f.status = "cancelled";
          f.error = "已停止整理，保存的原文件仍可查看。";
        }
    } else if (input.action === "retry") {
      batch.stopped = false;
      for (const f of files)
        if (["failed", "cancelled"].includes(f.status)) {
          f.status = f.document ? "queued" : "waiting";
          f.error = "";
        }
    } else if (input.action === "uploadFailed") {
      requireValue(files.length === 1, "请指定未完成的文件。");
      if (
        !files[0].document &&
        !["cancelled", "rejected"].includes(files[0].status)
      ) {
        files[0].status = "failed";
        files[0].error = "这份文件还没传完，可以重新选择原文件后再试。";
      }
    } else if (input.action === "kind") {
      requireValue(
        files.length === 1 && files[0].document,
        "请先选一份已保存的资料。",
      );
      requireValue(
        ["auto", "guide", "paper", "answers"].includes(input.kind),
        "请选择参考资料、习题或答案。",
      );
      requireValue(
        terminal.has(files[0].status),
        "请等这份资料整理完成后再调整用途。",
      );
      files[0].kind = input.kind;
      files[0].status = "queued";
      files[0].phase = "organize";
      files[0].error = "";
      batch.stopped = false;
    } else if (input.action === "pair") {
      requireValue(
        files.length === 1 && files[0].document,
        "请先选一份已经保存的习题。",
      );
      const answer = this.documents.get(
        course,
        String(input.answerDocument || ""),
      );
      requireValue(
        answer.category === "answers" && answer.id !== files[0].document,
        "请选择对应的答案文件。",
      );
      requireValue(
        readSourceAnswers(answer).size > 0,
        "这份答案还没有读取完整，可以先重试读取内容。",
      );
      requireValue(
        !["reading", "organizing"].includes(files[0].status),
        "这份资料正在整理，请完成后再配对。",
      );
      files[0].answerDocument = answer.id;
      files[0].status = "queued";
      files[0].phase = "organize";
      files[0].error = "";
      batch.stopped = false;
    } else throw Object.assign(new Error("请重新选择操作。"), { status: 400 });
    this.store.put("imports", batch);
    this.kick();
    return this.public(batch);
  }
  removeDocument(course,documentId) {
    const doc=this.documents.get(course,documentId);
    const removed=this.documents.delete(course,documentId);
    const roots=new Set((doc.candidates||[]).map(c=>c.questionId).filter(Boolean));
    for(const q of this.store.questions(course).filter(q=>(q.sourceRefs||[]).some(ref=>ref.document===documentId || ref.answerFile===documentId))) roots.add(q.parent||q.id);
    this.store.transaction(()=>{
      for(const root of roots) {
        const original=this.store.question(course,root);
        if(!original)continue;
        const refs=(original.sourceRefs||[]).filter(ref=>ref.document!==documentId && ref.answerFile!==documentId);
        const stillSourced=refs.length>0 || original.origin==="archive" || original.archiveRefs?.length;
        const quality=stillSourced?original.quality:{state:"held",reason:"原资料已删除，题目保留在学习记录中，不再推荐练习。",at:new Date().toISOString()};
        const source=refs[0]?.source || (stillSourced?original.source:`《${doc.name}》已删除（题目记录保留）`);
        for(const q of this.store.questions(course).filter(q=>q.id===root || q.parent===root)) {
          this.store.putQuestion(course,{...q,source,sourceRefs:refs,sourceFile:refs[0]?.document || (stillSourced?q.sourceFile:null),sourcePage:refs[0]?.page || (stillSourced?q.sourcePage:null),quality,
            override:q.origin==="archive"?{...q.override,source,sourceRefs:refs,quality}:q.override},q.origin);
        }
      }
      for(const batch of this.store.list("imports",course)) {
        let changed=false;
        for(const item of batch.files) {
          if(item.document===documentId) {item.document=null;item.status="cancelled";item.error="资料已删除。";changed=true;}
          if(item.answerDocument===documentId) {item.answerDocument=null;if(item.document){item.status="review";item.error="对应的答案资料已删除，请重新配对。";}changed=true;}
        }
        if(changed)this.store.put("imports",batch);
      }
      this.store.markDirty(course);
    });
    this.store.materialize(course);
    return {...removed,retainedQuestions:roots.size};
  }
  queued() {
    return this.store
      .courses()
      .flatMap((c) => this.store.list("imports", c.id))
      .filter((b) => !b.stopped)
      .flatMap((b) =>
        b.files
          .filter((f) => f.status === "queued")
          .map((f) => ({ batch: b, file: f })),
      )
      .sort(
        (a, b) =>
          this.priority(a.file) - this.priority(b.file) ||
          a.batch.createdAt.localeCompare(b.batch.createdAt),
      );
  }
  queueMatchedAnswers() {
    for (const { id: course } of this.store.courses()) {
      for (const batch of this.store.list("imports", course)) {
        if (!batch.visual || batch.stopped || !batch.files.every((file) => terminal.has(file.status)))
          continue;
        const docs = [...new Set(batch.files
          .filter((file) => file.document && ["ready", "review", "duplicate"].includes(file.status))
          .map((file) => file.document))]
          .map((id) => this.store.get("documents", id)).filter(Boolean);
        for (const file of batch.files) {
          if (file.kind !== "paper" || file.status !== "review" || file.answerDocument || !file.result?.held) continue;
          const paper = docs.find((doc) => doc.id === file.document);
          if (!paper) continue;
          const matches = docs.filter((doc) =>
            doc.category === "answers" && matchesAnswer(paper, doc),
          );
          if (matches.length !== 1 || !readSourceAnswers(matches[0]).size) continue;
          if (docs.some((doc) => doc.id !== paper.id && doc.category === "paper" && matchesAnswer(doc, matches[0])))
            continue;
          this.update(course, batch.id, file.id, {
            answerDocument: matches[0].id,
            status: "queued",
            phase: "organize",
          });
        }
      }
    }
  }
  priority(file) {
    return file.phase === "ocr"
      ? 3
      : /\.(txt|md)$/i.test(file.name)
        ? 0
        : /\.pdf$/i.test(file.name)
          ? 1
          : 3;
  }
  kick() {
    if (this.task || this.closing) return;
    this.task = Promise.resolve()
      .then(async () => {
        while (!this.closing) {
          this.queueMatchedAnswers();
          const next = this.queued()[0];
          if (!next) break;
          await this.process(next.batch, next.file);
        }
      })
      .catch((error) => {
        console.error("资料整理未完成：", error.message);
      })
      .finally(() => {
        this.task = null;
        if (!this.closing && this.queued().length) this.kick();
      });
  }
  async process(batch, file) {
    const { course, id } = batch;
    const current = () =>
      this.get(course, id).files.find((f) => f.id === file.id);
    const active = () =>
      !this.get(course, id).stopped && current().status !== "cancelled";
    try {
      let doc = this.documents.get(course, file.document);
      if (!fs.existsSync(doc.file || ""))
        throw new Error("原文件找不到了，请重新添加这一份。");
      const isImage = [".png", ".jpg", ".jpeg", ".webp"].includes(doc.ext);
      const visual = batch.visual && (doc.ext === ".pdf" || isImage);
      if (
        file.phase !== "organize" &&
        (doc.status !== "extracted" || file.phase === "ocr" ||
          (visual && doc.extractionMethod !== "vision"))
      ) {
        this.update(course, id, file.id, { status: "reading" });
        const job = this.documents.startExtract(
          course,
          doc.id,
          !visual && (isImage || file.phase === "ocr"),
          { visual, visualPrompt: batch.visualPrompt },
        );
        this.update(course, id, file.id, { job: job.id });
        await this.documents.waitForIdle();
        const result = this.store.get("jobs", job.id);
        if (!active()) return;
        if (result.status !== "completed")
          throw new Error(result.error || "这份资料没能读取，请再试一次。");
        doc = this.documents.get(course, doc.id);
      }
      if (!active()) return;
      if (
        !visual && doc.ext === ".pdf" &&
        file.phase !== "ocr" &&
        doc.pages.some((p) => p.scan)
      ) {
        this.update(course, id, file.id, { status: "queued", phase: "ocr" });
        return;
      }
      this.update(course, id, file.id, { status: "organizing" });
      const parsed = parseSourcePaper(doc);
      let kind = file.kind;
      if (kind === "auto")
        kind = parsed.questions.some((q) => q.options.length >= 2)
          ? "paper"
          : readSourceAnswers(doc).size || /答案|解析/.test(doc.name)
            ? "answers"
            : /习题|试卷|月考|模拟卷|练习/.test(doc.name)
              ? "paper"
              : "guide";
      let result = { questions: 0, ready: 0, held: 0 };
      if (kind === "paper") {
        const answer = current().answerDocument
          ? this.documents.get(course, current().answerDocument)
          : null;
        result = organizePaper(this.store, course, doc, answer, {
          allowMissingExplanation: batch.visual,
        });
      } else {
        this.store.put("documents", {
          ...doc,
          category: kind,
          candidates: [],
          importedCount: 0,
          note:
            kind === "answers"
              ? "答案资料已保存，可以与对应的习题配对。"
              : "资料已整理，可以打开阅读或查找内容。",
        });
      }
      const warning =
        kind === "paper" && !result.questions
          ? "没有找到可对应的题目，请打开原文检查，或调整资料用途。"
          : "";
      if (active())
        this.update(course, id, file.id, {
          status:
            result.held || warning || result.issues?.length
              ? "review"
              : "ready",
          kind,
          result,
          warning,
          error: "",
          phase: "organize",
        });
    } catch (error) {
      if (active())
        this.update(course, id, file.id, {
          status: "failed",
          error: !error.code && /Invalid PDF|password/i.test(error.message)
            ? "这份 PDF 暂时读不出来，请检查文件是否损坏或需要密码后重试。"
            : error.message,
        });
    }
  }
  async waitForIdle() {
    while (this.task) await this.task;
  }
  async close() {
    this.closing = true;
    await this.waitForIdle();
  }
}
