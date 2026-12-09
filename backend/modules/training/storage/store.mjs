import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  loadArchive,
  hash,
  today,
  normalizeId,
  normalizeText,
  read,
} from "../archive/legacy.mjs";

export class Store {
  constructor(root, dataDir = path.join(root, ".local")) {
    this.root = root;
    this.dataDir = dataDir;
    fs.mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, "study.sqlite"));
    this.db
      .exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS questions(course TEXT, id TEXT, origin TEXT, data TEXT NOT NULL, PRIMARY KEY(course,id));
      CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, course TEXT, question TEXT, origin TEXT, at TEXT, data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS event_course ON events(course,at);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, course TEXT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, course TEXT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS batches(course TEXT, number INTEGER, data TEXT NOT NULL, PRIMARY KEY(course,number));
      CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, course TEXT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS imports(id TEXT PRIMARY KEY, course TEXT, data TEXT NOT NULL);
      CREATE VIRTUAL TABLE IF NOT EXISTS search USING fts5(course UNINDEXED, id UNINDEXED, text, tokenize='trigram');`);
  }

  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  setting(key, value) {
    if (value !== undefined)
      this.db
        .prepare("INSERT OR REPLACE INTO settings VALUES (?,?)")
        .run(key, JSON.stringify(value));
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key=?")
      .get(key);
    return row ? JSON.parse(row.value) : null;
  }

  courses() {
    return this.db
      .prepare("SELECT data FROM courses ORDER BY rowid")
      .all()
      .map((r) => JSON.parse(r.data));
  }
  course(id) {
    return JSON.parse(
      this.db.prepare("SELECT data FROM courses WHERE id=?").get(id)?.data ||
        "null",
    );
  }
  putCourse(course) {
    this.db
      .prepare("INSERT OR REPLACE INTO courses VALUES (?,?)")
      .run(course.id, JSON.stringify(course));
    return course;
  }
  questions(course) {
    return this.db
      .prepare("SELECT data FROM questions WHERE course=?")
      .all(course)
      .map((r) => JSON.parse(r.data));
  }
  question(course, id) {
    return JSON.parse(
      this.db
        .prepare("SELECT data FROM questions WHERE course=? AND id=?")
        .get(course, id)?.data || "null",
    );
  }
  putQuestion(course, q, origin = "native") {
    this.db
      .prepare("INSERT OR REPLACE INTO questions VALUES (?,?,?,?)")
      .run(course, q.id, origin, JSON.stringify(q));
    this.db
      .prepare("DELETE FROM search WHERE course=? AND id=?")
      .run(course, q.id);
    this.db
      .prepare("INSERT INTO search VALUES (?,?,?)")
      .run(
        course,
        q.id,
        [q.id, q.title, q.stem, q.concept, q.source, q.ability].join("\n"),
      );
  }
  events(course) {
    return this.db
      .prepare("SELECT data FROM events WHERE course=? ORDER BY at,id")
      .all(course)
      .map((r) => JSON.parse(r.data));
  }
  event(id) {
    return JSON.parse(
      this.db.prepare("SELECT data FROM events WHERE id=?").get(id)?.data ||
        "null",
    );
  }
  putEvent(event) {
    this.db
      .prepare("INSERT OR REPLACE INTO events VALUES (?,?,?,?,?,?)")
      .run(
        event.id,
        event.course,
        event.question,
        event.origin,
        event.at,
        JSON.stringify(event),
      );
  }
  get(table, id) {
    if (!["sessions", "documents", "jobs", "imports"].includes(table))
      throw new Error("Invalid table");
    return JSON.parse(
      this.db.prepare(`SELECT data FROM ${table} WHERE id=?`).get(id)?.data ||
        "null",
    );
  }
  list(table, course) {
    if (!["sessions", "documents", "jobs", "imports"].includes(table))
      throw new Error("Invalid table");
    return this.db
      .prepare(`SELECT data FROM ${table} WHERE course=? ORDER BY rowid DESC`)
      .all(course)
      .map((r) => JSON.parse(r.data));
  }
  put(table, item) {
    if (!["sessions", "documents", "jobs", "imports"].includes(table))
      throw new Error("Invalid table");
    this.db
      .prepare(`INSERT OR REPLACE INTO ${table} VALUES (?,?,?)`)
      .run(item.id, item.course, JSON.stringify(item));
    return item;
  }
  removeDocument(course, id) {
    this.db
      .prepare("DELETE FROM documents WHERE id=? AND course=?")
      .run(id, course);
  }
  batches(course) {
    return this.db
      .prepare("SELECT data FROM batches WHERE course=? ORDER BY number")
      .all(course)
      .map((r) => JSON.parse(r.data));
  }
  putBatch(course, batch) {
    this.db
      .prepare("INSERT OR REPLACE INTO batches VALUES (?,?,?)")
      .run(course, batch.number, JSON.stringify(batch));
  }

  initialize() {
    if (!this.course("economics"))
      this.putCourse({
        id: "economics",
        name: "经济基础知识 · 历史档案",
        subject: "中级经济师经济基础知识",
        mode: "review",
        examDate: null,
        confirmed: false,
        historical: true,
      });
    if (!this.course("new-exam"))
      this.putCourse({
        id: "new-exam",
        name: "新培训课程 · 主题待填写",
        subject: "",
        mode: "exam",
        examDate: null,
        confirmed: false,
        historical: false,
      });
    else {
      const starterCourse = this.course("new-exam");
      if (starterCourse.name === "新考试 · 科目待填写")
        this.putCourse({
          ...starterCourse,
          name: starterCourse.subject || "新培训课程 · 主题待填写",
        });
    }
    if (!this.setting("activeCourse")) this.setting("activeCourse", "new-exam");
    this.importArchive();
    for (const course of this.courses())
      if (this.setting(`dirty:${course.id}`)) this.materialize(course.id);
    for (const row of this.db.prepare("SELECT id,data FROM jobs").all()) {
      const job = JSON.parse(row.data);
      let ownerAlive = false;
      if (job.ownerPid)
        try {
          process.kill(job.ownerPid, 0);
          ownerAlive = true;
        } catch {}
      if (job.status === "running" && !ownerAlive)
        this.put("jobs", {
          ...job,
          status: "failed",
          error: "上次处理被中断，可重新运行提取。",
        });
    }
  }

  importArchive() {
    this.archive = loadArchive(this.root);
    const signature = hash("parser-v3:" + JSON.stringify(this.archive));
    if (this.setting("archiveHash") === signature) return;
    const course = "economics";
    this.transaction(() => {
      this.db
        .prepare("DELETE FROM events WHERE course=? AND origin='archive'")
        .run(course);
      for (const batch of this.archive.batches) {
        for (const entry of batch.entries) {
          const saved = this.question(course, entry.id);
          if (saved?.origin === "native") continue;
          const q = {
            ...entry,
            origin: "archive",
            verified: Boolean(
              entry.answer && !entry.conflict && entry.result !== "abnormal",
            ),
            status: entry.pending
              ? "pending"
              : entry.complete
                ? "graded"
                : "summary",
            fingerprint: hash(
              normalizeText(entry.stem) + JSON.stringify(entry.options),
            ),
            ...saved?.override,
            override: saved?.override,
          };
          const paths =
            this.archive.index
              .find((row) => normalizeId(row.T编号) === entry.id)
              ?.批次文件?.split(/[;；]/) || [];
          q.archiveRefs = paths;
          if (
            !saved ||
            (q.complete && !saved.complete) ||
            paths.indexOf(batch.file) === 0
          )
            this.putQuestion(course, q, "archive");
          if (entry.result)
            this.putEvent({
              id: `archive:${batch.number}:${entry.id}`,
              course,
              question: entry.id,
              origin: "archive",
              at: `${entry.date || this.archive.updated || "2026-10-01"}T12:00:00+08:00`,
              result: entry.result,
              hesitant: entry.hesitant,
              answer: entry.user,
              expected: entry.answer,
              concept: q.concept || "未标注",
              chapter: q.chapter || "未标注",
              ability: q.ability,
              mode: "practice",
              batch: batch.number,
              file: batch.file,
              conflict: entry.conflict,
              complete: entry.complete,
            });
        }
      }
      for (const row of this.archive.index) {
        const id = normalizeId(row.T编号);
        if (!this.question(course, id))
          this.putQuestion(
            course,
            {
              id,
              title: id,
              stem: "",
              options: [],
              source: "",
              origin: "archive",
              complete: false,
              verified: false,
              status: "summary",
              concept: "未标注",
              ability: "未标注",
              archiveRefs: row.批次文件.split(/[;；]/),
              note: "历史记录仅有索引，原始题干需在档案中核对。",
            },
            "archive",
          );
      }
      this.setting("archiveHash", signature);
    });
  }

  nextNumbers(course) {
    const qs = this.questions(course);
    const batchNumbers = [
      ...this.batches(course).map((b) => b.number),
      ...(course === "economics"
        ? this.archive.batches.map((b) => b.number)
        : []),
    ];
    return {
      question: Math.max(
        Math.max(0, ...qs.map((q) => Number(q.id.slice(1)))) + 1,
        this.course(course)?.numberFloor?.question || 1,
      ),
      batch: Math.max(
        Math.max(0, ...batchNumbers) + 1,
        this.course(course)?.numberFloor?.batch || 1,
      ),
    };
  }

  markDirty(course) {
    this.setting(`dirty:${course}`, true);
  }

  materialize(course) {
    const profile = this.course(course);
    const dir =
      course === "economics"
        ? path.join(this.root, "学习档案")
        : path.join(this.root, "学习档案", "课程", course);
    fs.mkdirSync(path.join(dir, "批次"), { recursive: true });
    const atomic = (file, data) => {
      const tmp = `${file}.${randomUUID()}.tmp`;
      fs.writeFileSync(tmp, data, "utf8");
      fs.renameSync(tmp, file);
    };
    const batches = this.batches(course);
    for (const batch of batches) {
      const session = this.get("sessions", batch.sessionId);
      const pending =
        !session ||
        session.status !== "completed" ||
        session.results.some((r) => r.result === "ungraded");
      let text = `# B${String(batch.number).padStart(3, "0")} · ${profile.subject || profile.name}\n\n日期：${batch.date}。状态：${pending ? "待作答或待批改" : "已批改"}。\n\n`;
      for (const id of batch.questions) {
        const q = this.question(course, id);
        text += `## ${q.id}｜${q.title}\n\n${q.stem}\n\n${q.options.map((o) => `${o.key}. ${o.text}`).join("\n\n")}\n\n`;
        const result = session?.results.find((r) => r.question === id);
        if (result && result.result !== "ungraded")
          text += `**1. 答案**\n\n用户答案：${result.answer}${result.hesitant ? "?" : ""}；正确答案：${q.answer}；${result.result === "correct" ? "正确" : "错误"}。\n\n**2. 选项解析**\n\n${q.analysis}\n\n**3. 完整知识点**\n\n${q.knowledge}\n\n`;
        else if (result) text += `用户作答已保存，等待核验后的批改。\n\n`;
        text += `**出处**：${q.source}\n\n`;
      }
      atomic(
        path.join(dir, "批次", `B${String(batch.number).padStart(3, "0")}.md`),
        text,
      );
    }
    const legacyIndex = course === "economics" ? this.archive.index : [];
    const nativeQuestions = this.questions(course).filter(
      (q) => course !== "economics" || ["native", "bank"].includes(q.origin),
    );
    const rows = legacyIndex
      .filter(
        (row) => !nativeQuestions.some((q) => q.id === normalizeId(row.T编号)),
      )
      .map((row) => [row.T编号, row.批次文件, row.状态来源, row.备注]);
    for (const q of nativeQuestions)
      rows.push([
        q.id,
        q.batch ? `批次/B${String(q.batch).padStart(3, "0")}.md` : "题库.json",
        q.status,
        q.concept || q.title,
      ]);
    atomic(
      path.join(dir, "题库.json"),
      JSON.stringify(
        this.questions(course).map((q) =>
          q.pending
            ? { ...q, answer: "", analysis: "", knowledge: "", raw: undefined }
            : q,
        ),
        null,
        2,
      ),
    );
    if (nativeQuestions.length || course !== "economics")
      atomic(
        path.join(dir, "题目索引.tsv"),
        [
          "T编号\t批次文件\t状态来源\t备注",
          ...rows.map((row) =>
            row
              .map((s) => String(s || "").replace(/[\t\r\n]/g, " "))
              .join("\t"),
          ),
        ].join("\n") + "\n",
      );
    const appEvents = this.events(course).filter((e) => e.origin !== "archive");
    const summary = `<!-- study-app:start -->\n# 学习首页\n\n更新时间 ${today()}\n\n当前科目 ${profile.subject || "待填写"}\n\n目标 ${profile.mode === "exam" ? "备考" : "长期巩固"}${profile.examDate ? `，考试日期 ${profile.examDate}` : "，日期待填写"}\n\n应用中新增作答 ${appEvents.length} 次，待批改 ${appEvents.filter((e) => e.result === "ungraded").length} 次。\n\n下一批 B${String(this.nextNumbers(course).batch).padStart(3, "0")}，下一题 ${normalizeId(`T${this.nextNumbers(course).question}`)}。\n<!-- study-app:end -->\n\n`;
    const statusFile = path.join(dir, "当前状态.md");
    const original = read(statusFile).replace(
      /<!-- study-app:start -->[\s\S]*?<!-- study-app:end -->\s*/g,
      "",
    );
    atomic(statusFile, summary + original);
    const eventsText = this.events(course)
      .map((event) => JSON.stringify(event))
      .join("\n");
    atomic(
      path.join(dir, "学习事件.jsonl"),
      eventsText ? eventsText + "\n" : "",
    );
    this.setting(`dirty:${course}`, false);
  }

  close() {
    this.db.close();
  }
}
