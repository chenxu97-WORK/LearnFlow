import fs from "node:fs";
import path from "node:path";
import { backup } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { Store } from "../storage/store.mjs";
import { Documents } from "../materials/documents.mjs";
import { hash, normalizeId } from "./legacy.mjs";
import { validateQuestion } from "../questions/validation.mjs";
import {
  exactQuestionKey,
  parseSourcePaper,
} from "../questions/source-paper.mjs";

export function collectMaterials(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter(
      (name) =>
        /\.pdf$/i.test(name) &&
        (/《经济基础》|高频速背宝典|经济基础-密押卷/.test(name) ||
          /课后习题.*(?:经济基础|第(?:7-12|13-17|22-27|28-32|33-37)章)/.test(
            name,
          ) ||
          /【word】[3567]月月考/i.test(name)),
    )
    .sort((a, b) => a.length - b.length || a.localeCompare(b, "zh-CN"))
    .map((name) => ({ name, file: path.join(directory, name) }));
}

export async function prepareMaterials(store, directory, progress = () => {}) {
  const documents = new Documents(store);
  try {
    documents.catalog("economics");
    const found = [
      ...collectMaterials(directory),
      ...store
        .list("documents", "economics")
        .filter((d) => fs.existsSync(d.file || ""))
        .map((d) => ({ name: d.name, file: d.file })),
    ];
    const unique = new Map();
    for (const input of found) {
      const fingerprint = hash(fs.readFileSync(input.file));
      if (!unique.has(fingerprint))
        unique.set(fingerprint, { ...input, fingerprint, copies: [] });
      unique.get(fingerprint).copies.push(input.file);
    }
    const output = [];
    const uploadDir = path.join(store.dataDir, "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    for (const item of unique.values()) {
      let doc = store
        .list("documents", "economics")
        .find((d) => d.fingerprint === item.fingerprint);
      if (!doc) {
        const result = documents.upload("economics", {
          name: item.name,
          version: "2026 年备考资料",
          base64: fs.readFileSync(item.file).toString("base64"),
        });
        doc = documents.get("economics", result.id);
      }
      const durable = path.join(
        uploadDir,
        `economics-${item.fingerprint}${doc.ext}`,
      );
      if (!fs.existsSync(durable))
        fs.copyFileSync(item.file, durable, fs.constants.COPYFILE_EXCL);
      doc.file = durable;
      doc.migration = {
        version: 1,
        originals: [
          ...new Set([...(doc.migration?.originals || []), ...item.copies]),
        ],
      };
      doc.category =
        doc.ext !== ".pdf"
          ? "support"
          : /月考|课后习题|密押卷/.test(doc.name)
            ? "paper"
            : "guide";
      doc.version ||=
        doc.ext === ".pdf" ? "2026 年备考资料" : "历史题源文字与核对资料";
      store.put("documents", doc);
      if (
        doc.ext === ".pdf" &&
        (!doc.pages.length ||
          doc.pages.filter((page) => page.scan).length > doc.pages.length / 2)
      ) {
        progress(`正在整理：${doc.name}`);
        const job = documents.startExtract("economics", doc.id, true);
        await documents.waitForIdle();
        const result = store.get("jobs", job.id);
        if (result.status !== "completed")
          throw new Error(`${doc.name}：${result.error}`);
        doc = documents.get("economics", doc.id);
      }
      output.push(doc);
    }
    return output;
  } finally {
    await documents.close();
  }
}

export async function makeMigrationBackup(store) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const directory = path.join(store.dataDir, "backups", `economics-${stamp}`);
  fs.mkdirSync(directory, { recursive: true });
  await backup(store.db, path.join(directory, "study.sqlite"));
  if (fs.existsSync(path.join(store.root, "学习档案")))
    fs.cpSync(
      path.join(store.root, "学习档案"),
      path.join(directory, "学习档案"),
      { recursive: true },
    );
  return directory;
}

export function migrateQuestionBank(store, docs) {
  const course = "economics";
  const before = {
    events: store.events(course),
    batches: store.batches(course),
  };
  const existing = store.questions(course);
  const byKey = new Map();
  for (const q of existing.filter(
    (q) => q.complete && q.verified && !q.pending && !q.conflict,
  )) {
    const key = exactQuestionKey(q);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(q);
  }
  const papers = docs
    .filter((d) => d.ext === ".pdf" && d.category === "paper")
    .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  const parsed = papers.map((doc) => ({ doc, ...parseSourcePaper(doc) }));
  const groups = new Map();
  for (const paper of parsed)
    for (const q of paper.questions) {
      const key = exactQuestionKey(q);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(q);
    }
  const ids = new Map();
  const added = [];
  const linked = new Set();
  const issues = [];
  store.transaction(() => {
    let number = store.nextNumbers(course).question;
    for (const [key, originals] of groups) {
      const ready = originals.filter((q) => !q.reviewReasons.length);
      if (!ready.length) continue;
      const q = ready[0];
      const previous = byKey.get(key) || [];
      if (new Set([...ready, ...previous].map((q) => q.answer)).size > 1) {
        for (const candidate of originals)
          candidate.reviewReasons.push(
            "相同题目的参考答案有出入，暂不加入推荐练习",
          );
        continue;
      }
      if (previous.length) {
        ids.set(key, previous[0].id);
        linked.add(previous[0].id);
        continue;
      }
      const checked = validateQuestion(q);
      const id = normalizeId(`T${number++}`);
      store.putQuestion(
        course,
        {
          ...checked,
          id,
          origin: "bank",
          createdAt: new Date().toISOString(),
          sourceKey: q.key,
          sourceRefs: originals.map((item) => ({
            key: item.key,
            source: item.source,
            document: item.sourceFile,
            page: item.page,
            originalNumber: item.originalNumber,
            section: item.section,
          })),
        },
        "bank",
      );
      ids.set(key, id);
      added.push(id);
    }
    for (const paper of parsed) {
      const doc = store.get("documents", paper.doc.id);
      doc.candidates = paper.questions.map((q) => {
        const questionId = !q.reviewReasons.length
          ? ids.get(exactQuestionKey(q))
          : null;
        if (!questionId)
          issues.push({
            document: doc.name,
            originalNumber: q.originalNumber,
            section: q.section,
            page: q.page,
            reasons: q.reviewReasons,
          });
        return {
          key: q.key,
          originalNumber: q.originalNumber,
          section: q.section,
          page: q.page,
          stem: q.stem,
          options: q.options,
          questionType: q.questionType,
          source: q.source,
          questionId: questionId || null,
          status: questionId ? "imported" : "needs-verification",
          reviewReasons: q.reviewReasons,
        };
      });
      doc.importedCount = doc.candidates.filter((q) => q.questionId).length;
      doc.note = `已对应原卷的题目、选项和参考答案；${doc.importedCount} 道题可在“做题”中练习。${doc.candidates.length > doc.importedCount ? `另有 ${doc.candidates.length - doc.importedCount} 道题需核对。` : ""}`;
      store.put("documents", doc);
    }
    for (const guide of docs.filter((d) => d.category === "guide")) {
      const doc = store.get("documents", guide.id);
      doc.note = /高频/.test(doc.name)
        ? "扫描资料已识别文字，可以查找内容；公式和图表请结合原 PDF 阅读。"
        : "可直接打开原 PDF 阅读，也可以在资料中查找内容。";
      store.put("documents", doc);
    }
    const profile = store.course(course);
    store.putCourse({
      ...profile,
      name: "中级经济师《经济基础知识》",
      subject: "中级经济师《经济基础知识》",
      confirmed: true,
      mode: "exam",
      examDate: profile.examDate || null,
      historical: true,
    });
    store.setting("activeCourse", course);
    store.markDirty(course);
  });
  store.materialize(course);
  if (
    JSON.stringify(before.events) !== JSON.stringify(store.events(course)) ||
    JSON.stringify(before.batches) !== JSON.stringify(store.batches(course))
  )
    throw new Error("迁移检查失败：学习记录发生了非预期变化");
  return {
    sourceQuestionCount: parsed.reduce((n, p) => n + p.questions.length, 0),
    uniqueQuestionCount: groups.size,
    added: added.length,
    linked: linked.size,
    available: ids.size,
    issues,
    papers: parsed.map((p) => ({
      id: p.doc.id,
      name: p.doc.name,
      count: p.questions.length,
      available: store.get("documents", p.doc.id).importedCount,
    })),
    nextNumbers: store.nextNumbers(course),
  };
}

export async function migrateEconomics(store, directory, progress = () => {}) {
  const backupPath = await makeMigrationBackup(store);
  const docs = await prepareMaterials(store, directory, progress);
  const result = migrateQuestionBank(store, docs);
  const report = {
    at: new Date().toISOString(),
    course: "economics",
    backupPath,
    pdfCount: docs.filter((d) => d.ext === ".pdf").length,
    supportCount: docs.filter((d) => d.category === "support").length,
    ...result,
  };
  fs.writeFileSync(
    path.join(store.root, "学习档案", "资料迁移清单.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  return report;
}

export async function runEconomicsMigration(
  directory = "D:\\浏览器",
  root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../..",
  ),
  progress = console.log,
) {
  const store = new Store(root);
  try {
    store.initialize();
    return await migrateEconomics(store, directory, progress);
  } finally {
    store.close();
  }
}
