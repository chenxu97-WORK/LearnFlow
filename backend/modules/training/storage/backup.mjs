import fs from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { requireValue } from "../../../platform/validation.mjs";

export const backupLimits = {
  upload: 128 * 1024 * 1024,
  unpacked: 256 * 1024 * 1024,
};
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const arrays = [
  "questions",
  "events",
  "sessions",
  "batches",
  "documents",
  "jobs",
  "imports",
];
const extensions = new Set([
  ".pdf",
  ".txt",
  ".md",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);
const clone = (value) => JSON.parse(JSON.stringify(value));
const validId = (id) => typeof id === "string" && /^[\w.-]{1,180}$/.test(id);
const fail = (
  condition,
  message = "备份中的记录不完整或关联有误，请选择其他备份。",
) => requireValue(condition, message, 400);

export class FullBackup {
  constructor({ store, study, trainingAI }) {
    Object.assign(this, { store, study, trainingAI });
    this.dir = path.join(store.dataDir, "restore-previews");
    store.db.exec(
      "CREATE TABLE IF NOT EXISTS backup_restore_receipts(token TEXT PRIMARY KEY, data TEXT NOT NULL)",
    );
  }

  export(course, all = false) {
    this.study.course(course);
    const blobs = new Map();
    let assetBytes = 0;
    const addBlob = (bytes) => {
      const id = hash(bytes);
      if (!blobs.has(id)) {
        assetBytes += bytes.length;
        fail(
          assetBytes <= 160 * 1024 * 1024,
          "原文件合计较大，请分别备份各课程。",
        );
        blobs.set(id, {
          id,
          bytes: bytes.length,
          base64: bytes.toString("base64"),
        });
      }
      return id;
    };
    const courses = this.store.transaction(() =>
      (all ? this.store.courses() : [this.store.course(course)]).map(
        (profile) => {
          const data = clone(this.study.exportData(profile.id));
          delete data.version;
          delete data.exportedAt;
          data.nextNumbers = this.store.nextNumbers(profile.id);
          data.historicalSummary = this.study.report(
            profile.id,
          ).historicalSummary;
          for (const table of ["jobs", "imports"])
            data[table] = clone(this.store.list(table, profile.id));
          data.assets = [];
          data.archives = [];
          for (const doc of this.store.list("documents", profile.id)) {
            const ext = String(doc.ext || "").toLowerCase();
            if (
              doc.file &&
              extensions.has(ext) &&
              fs.existsSync(doc.file) &&
              fs.statSync(doc.file).isFile()
            ) {
              const bytes = fs.readFileSync(doc.file);
              fail(
                bytes.length <= 100 * 1024 * 1024,
                "单份原资料超过 100 MB，请先单独备份该资料。",
              );
              data.assets.push({ document: doc.id, blob: addBlob(bytes) });
            }
          }
          const archiveRoot = path.resolve(this.store.root, "学习档案");
          const references = new Set(
            data.questions.flatMap((q) => [
              ...(q.archiveRefs || []),
              ...(typeof q.file === "string" ? [q.file] : []),
            ]),
          );
          for (const ref of references) {
            const filename = path.resolve(archiveRoot, ref);
            if (
              filename.startsWith(archiveRoot + path.sep) &&
              [".md", ".tsv"].includes(path.extname(filename)) &&
              fs.existsSync(filename) &&
              fs.statSync(filename).isFile()
            ) {
              data.archives.push({
                reference: ref,
                blob: addBlob(fs.readFileSync(filename)),
              });
            }
          }
          const reachable = (target) =>
            target.startsWith("document:")
              ? data.documents.some((d) => d.id === target.slice(9))
              : data.questions.some((q) => q.id === target.slice(9));
          data.aiResults = this.store.db
            .prepare(
              "SELECT target,scope,data FROM training_ai_results WHERE course=?",
            )
            .all(profile.id)
            .filter((row) => row.target === "report" || reachable(row.target))
            .map((row) => {
              const result = JSON.parse(row.data);
              let current = false;
              try {
                current =
                  this.aiPreview(profile.id, row.target, row.scope)
                    .fingerprint === result.fingerprint;
              } catch {}
              return { target: row.target, scope: row.scope, result, current };
            });
          data.aiAnnotations = this.store.db
            .prepare(
              "SELECT target,scope,data FROM training_ai_annotations WHERE course=?",
            )
            .all(profile.id)
            .filter((row) => reachable(row.target))
            .map((row) => ({
              target: row.target,
              scope: row.scope,
              annotation: JSON.parse(row.data),
            }));
          for (const q of data.questions)
            if (q.file && data.archives.some((a) => a.reference === q.file))
              q.archiveRefs = [...new Set([...(q.archiveRefs || []), q.file])];
          // 运行路径、任务进程与凭据配置不属于便携业务记录。
          const strip = (value) => {
            if (Array.isArray(value)) return value.map(strip);
            if (value && typeof value === "object")
              return Object.fromEntries(
                Object.entries(value)
                  .filter(([key]) => !["file", "ownerPid"].includes(key))
                  .map(([key, item]) => [key, strip(item)]),
              );
            return value;
          };
          return strip(data);
        },
      ),
    );
    const manifest = {
      format: "department-training-backup",
      version: 2,
      createdAt: new Date().toISOString(),
      courses,
      blobs: [...blobs.values()],
    };
    const bytes = Buffer.from(JSON.stringify(manifest));
    fail(
      bytes.length <= backupLimits.unpacked,
      "这份备份超过 256 MB，请分别备份各课程。",
    );
    const zipped = gzipSync(bytes);
    fail(
      zipped.length <= backupLimits.upload,
      "这份备份超过 128 MB，请分别备份各课程。",
    );
    return zipped;
  }

  decode(bytes) {
    fail(
      Buffer.isBuffer(bytes) &&
        bytes.length > 0 &&
        bytes.length <= backupLimits.upload,
      "备份为空或超过 128 MB。",
    );
    let data;
    try {
      data = JSON.parse(
        gunzipSync(bytes, { maxOutputLength: backupLimits.unpacked }).toString(
          "utf8",
        ),
      );
    } catch {
      fail(false, "这份完整备份无法读取，可能已损坏或超过容量限制。");
    }
    try {
      this.validate(data);
    } catch (error) {
      if (error.status) throw error;
      fail(false);
    }
    return data;
  }

  validate(data) {
    fail(
      data?.format === "department-training-backup" &&
        data.version === 2 &&
        Array.isArray(data.courses) &&
        data.courses.length > 0 &&
        data.courses.length <= 100 &&
        Array.isArray(data.blobs) &&
        data.blobs.length <= 3000,
      "完整备份的格式或版本不支持。",
    );
    const blobs = new Map();
    for (const blob of data.blobs) {
      fail(
        blob &&
          typeof blob.id === "string" &&
          /^[a-f0-9]{64}$/.test(blob.id) &&
          !blobs.has(blob.id) &&
          typeof blob.base64 === "string" &&
          blob.base64.length % 4 === 0,
      );
      const bytes = Buffer.from(blob.base64, "base64");
      fail(
        bytes.toString("base64") === blob.base64 &&
          bytes.length === blob.bytes &&
          bytes.length <= 100 * 1024 * 1024 &&
          hash(bytes) === blob.id,
        "备份中的原文件校验失败，请使用未修改的备份。",
      );
      blobs.set(blob.id, blob);
    }
    const courses = new Set();
    const unique = (items, field) =>
      items.every((item) => item && typeof item === "object") &&
      new Set(items.map((item) => item[field])).size === items.length;
    for (const c of data.courses) {
      fail(
        c?.course &&
          validId(c.course.id) &&
          !courses.has(c.course.id) &&
          typeof c.course.name === "string",
      );
      courses.add(c.course.id);
      for (const key of [
        ...arrays,
        "assets",
        "archives",
        "aiResults",
        "aiAnnotations",
      ])
        fail(
          Array.isArray(c[key]) &&
            c[key].length <= (key === "events" ? 100000 : 10000),
        );
      for (const key of [
        "questions",
        "events",
        "sessions",
        "documents",
        "jobs",
        "imports",
      ])
        fail(
          unique(c[key], "id") &&
            c[key].every(
              (item) =>
                typeof item.id === "string" &&
                item.id.length <= 300 &&
                (!item.course || item.course === c.course.id),
            ),
        );
      const qids = new Set(c.questions.map((q) => q.id)),
        dids = new Set(c.documents.map((d) => d.id)),
        sids = new Set(c.sessions.map((s) => s.id));
      const globalIds = [
        c.course.id,
        ...["documents", "sessions", "jobs", "imports", "events"].flatMap(
          (key) => c[key].map((item) => item.id),
        ),
      ];
      fail(
        new Set(globalIds).size === globalIds.length &&
          globalIds.every((id) => !qids.has(id)),
      );
      const eventMap = new Map(c.events.map((event) => [event.id, event]));
      for (const q of c.questions)
        fail(
          /^T\d+$/.test(q.id) &&
            typeof q.stem === "string" &&
            Array.isArray(q.options) &&
            q.options.every(
              (o) =>
                o && typeof o.key === "string" && typeof o.text === "string",
            ) &&
            (!q.parent || qids.has(q.parent)) &&
            (!q.archiveRefs || Array.isArray(q.archiveRefs)),
        );
      for (const e of c.events)
        fail(
          qids.has(e.question) &&
            ["correct", "wrong", "ungraded", "abnormal", "conflict"].includes(
              e.result,
            ) &&
            typeof e.at === "string" &&
            Number.isFinite(Date.parse(e.at)) &&
            (!e.session || sids.has(e.session)),
        );
      for (const s of c.sessions) {
        fail(
          validId(s.id) &&
            ["active", "completed"].includes(s.status) &&
            ["practice", "review", "exam"].includes(s.mode) &&
            Array.isArray(s.questions) &&
            s.questions.every((id) => qids.has(id)) &&
            s.drafts &&
            typeof s.drafts === "object" &&
            !Array.isArray(s.drafts) &&
            Array.isArray(s.results),
        );
        fail(
          Object.entries(s.drafts).every(
            ([id, draft]) =>
              s.questions.includes(id) &&
              draft &&
              typeof draft.answer === "string",
          ),
        );
        fail(
          s.results.every(
            (r) =>
              r &&
              s.questions.includes(r.question) &&
              eventMap.get(r.id)?.question === r.question,
          ) &&
            (s.status !== "active" || s.results.length === 0),
        );
        if (s.sourceContext)
          fail(
            validId(s.sourceContext.document) &&
              Array.isArray(s.sourceContext.entries) &&
              s.sourceContext.entries.every((e) => qids.has(e.questionId)),
          );
      }
      fail(unique(c.batches, "number"));
      for (const b of c.batches)
        fail(
          Number.isInteger(b.number) &&
            b.number > 0 &&
            Array.isArray(b.questions) &&
            b.questions.every((id) => qids.has(id)) &&
            (!b.sessionId || sids.has(b.sessionId)),
        );
      for (const d of c.documents)
        fail(
          validId(d.id) &&
            typeof d.name === "string" &&
            Array.isArray(d.pages) &&
            d.pages.every(
              (p) =>
                p && Number.isInteger(p.page) && typeof p.text === "string",
            ) &&
            (!d.candidates ||
              (Array.isArray(d.candidates) &&
                d.candidates.every(
                  (item) => !item.questionId || qids.has(item.questionId),
                ))),
        );
      for (const d of c.documents) if (d.reading) {
        fail(Number.isInteger(d.reading.page) && d.reading.notes && typeof d.reading.notes === "object" && !Array.isArray(d.reading.notes));
        fail(Object.entries(d.reading.notes).every(([page, note]) => /^\d+$/.test(page) && note && typeof note.text === "string" && note.text.length <= 4000 && Number.isInteger(note.revision) && note.revision >= 0));
      }
      fail(unique(c.assets, "document"));
      for (const a of c.assets)
        fail(
          dids.has(a.document) &&
            blobs.has(a.blob) &&
            extensions.has(c.documents.find((d) => d.id === a.document).ext),
        );
      for (const a of c.archives)
        fail(typeof a.reference === "string" && blobs.has(a.blob));
      for (const j of c.jobs) fail(validId(j.id));
      for (const batch of c.imports)
        fail(validId(batch.id) && Array.isArray(batch.files));
      const targetExists = (target) =>
        typeof target === "string" &&
        (target.startsWith("document:")
          ? dids.has(target.slice(9))
          : target.startsWith("question:") && qids.has(target.slice(9)));
      for (const row of c.aiResults) {
        const r = row.result;
        fail(
          (row.target === "report"
            ? /^(all|practice|review|exam):(all|7|30)$/.test(row.scope) && r?.kind === "report"
            : targetExists(row.target) && r?.kind !== "report") &&
            typeof row.scope === "string" &&
            r &&
            typeof r.callId === "string" &&
            typeof r.fingerprint === "string" &&
            typeof r.createdAt === "string" &&
            r.source &&
            typeof r.source.name === "string",
        );
        fail(
          r.kind === "material"
            ? typeof r.summary === "string" &&
                Array.isArray(r.points) &&
                r.points.every(
                  (p) =>
                    typeof p.text === "string" &&
                    Number.isInteger(p.page) &&
                    typeof p.quote === "string",
                )
            : r.kind === "report"
              ? typeof r.summary === "string" &&
                typeof r.nextStep === "string" &&
                [r.strengths, r.focus].every(
                  (items) => Array.isArray(items) && items.every((item) => typeof item === "string"),
                )
              : r.kind === "explanation" && typeof r.explanation === "string",
        );
      }
      for (const row of c.aiAnnotations)
        fail(
          targetExists(row.target) &&
            typeof row.scope === "string" &&
            row.annotation &&
            typeof row.annotation.note === "string" &&
            row.annotation.note.length <= 4000 &&
            [null, "helpful", "issue"].includes(row.annotation.feedback) &&
            Number.isInteger(row.annotation.revision) &&
            row.annotation.revision >= 0,
        );
      fail(
        c.nextNumbers &&
          Number.isInteger(c.nextNumbers.question) &&
          c.nextNumbers.question > 0 &&
          Number.isInteger(c.nextNumbers.batch) &&
          c.nextNumbers.batch > 0,
      );
    }
  }

  preview(bytes) {
    const data = this.decode(bytes);
    fs.mkdirSync(this.dir, { recursive: true });
    for (const name of fs.readdirSync(this.dir)) {
      const file = path.join(this.dir, name);
      if (
        /^[\w-]+\.gz$/.test(name) &&
        Date.now() - fs.statSync(file).mtimeMs > 3600000
      )
        fs.unlinkSync(file);
    }
    const existing = fs
      .readdirSync(this.dir)
      .filter((name) => /^[\w-]+\.gz$/.test(name))
      .sort(
        (a, b) =>
          fs.statSync(path.join(this.dir, a)).mtimeMs -
          fs.statSync(path.join(this.dir, b)).mtimeMs,
      );
    while (existing.length >= 3)
      fs.unlinkSync(path.join(this.dir, existing.shift()));
    const token = randomUUID();
    fs.writeFileSync(path.join(this.dir, token + ".gz"), bytes, { flag: "wx" });
    return {
      token,
      createdAt: data.createdAt,
      courses: data.courses.map((c) => ({
        name: c.course.name,
        questions: c.questions.length,
        answers: c.events.length,
        sessions: c.sessions.length,
        unfinished: c.sessions.filter((s) => s.status === "active").length,
        documents: c.documents.length,
        files: c.assets.length,
        missingFiles: c.documents.length - c.assets.length,
        aiResults: c.aiResults.length,
        notes: c.aiAnnotations.length + c.documents.reduce((total, doc) => total + Object.values(doc.reading?.notes || {}).filter((note) => note.text?.trim()).length, 0),
      })),
    };
  }

  aiPreview(course, identity, scope) {
    if (identity === "report") {
      const [mode, period] = scope.split(":");
      return this.trainingAI.prepareReport(course, { mode, period });
    }
    if (identity.startsWith("document:")) {
      const [start, end] = scope.split(":").map(Number);
      return this.trainingAI.prepare(
        course,
        { document: identity.slice(9) },
        { start, end },
      );
    }
    const root = identity.slice(9);
    const session = this.store.list("sessions", course).find(
      (s) =>
        s.status === "completed" &&
        s.questions.some((id) => {
          const q = this.store.question(course, id);
          return (q?.parent || id) === root;
        }),
    );
    fail(session, "这条补充讲解没有关联的已提交练习。");
    const question = session.questions.find(
      (id) => (this.store.question(course, id)?.parent || id) === root,
    );
    return this.trainingAI.prepare(course, { session: session.id, question });
  }

  restore(token) {
    fail(
      typeof token === "string" && /^[a-f0-9-]{36}$/.test(token),
      "请先选择备份并查看预览。",
    );
    const receipt = this.store.db
      .prepare("SELECT data FROM backup_restore_receipts WHERE token=?")
      .get(token);
    if (receipt) return JSON.parse(receipt.data);
    const filename = path.join(this.dir, token + ".gz");
    fail(
      fs.existsSync(filename) &&
        Date.now() - fs.statSync(filename).mtimeMs < 3600000,
      "预览已过期，请重新选择备份。",
    );
    const data = this.decode(fs.readFileSync(filename));
    const blobMap = new Map(data.blobs.map((blob) => [blob.id, blob]));
    const created = [],
      archiveDirs = [];
    const result = { courses: [], warnings: [] };
    const writeNew = (file, bytes) => {
      const descriptor = fs.openSync(file, "wx", 0o600);
      created.push(file);
      try {
        fs.writeFileSync(descriptor, bytes);
      } finally {
        fs.closeSync(descriptor);
      }
    };
    try {
      this.store.transaction(() => {
        for (const original of data.courses) {
          const c = clone(original),
            id = `restore-${randomUUID()}`;
          const ids = new Map([[c.course.id, id]]);
          for (const table of ["documents", "sessions", "jobs", "imports"])
            for (const row of c[table]) ids.set(row.id, randomUUID());
          for (const e of c.events)
            ids.set(
              e.id,
              e.session
                ? `session:${ids.get(e.session)}:${e.question}`
                : `restore:${id}:${e.id}`,
            );
          const archiveRefs = new Map();
          for (const a of c.archives) {
            const relative = path.join(
              "课程",
              id,
              "历史原文",
              randomUUID() + ".md",
            );
            const file = path.join(this.store.root, "学习档案", relative);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            archiveDirs.push(path.dirname(file));
            writeNew(file, Buffer.from(blobMap.get(a.blob).base64, "base64"));
            archiveRefs.set(a.reference, relative);
          }
          const remap = (value, key = "") => {
            if (Array.isArray(value))
              return value.map((item) => remap(item, key));
            if (value && typeof value === "object")
              return Object.fromEntries(
                Object.entries(value)
                  .filter(([field]) => !["file", "ownerPid"].includes(field))
                  .map(([field, item]) => [field, remap(item, field)]),
              );
            if (typeof value !== "string") return value;
            if (key === "archiveRefs") return archiveRefs.get(value) || value;
            if (key === "identity" && value.startsWith("document:"))
              return `document:${ids.get(value.slice(9)) || value.slice(9)}`;
            return [
              "id",
              "course",
              "document",
              "sourceFile",
              "answerFile",
              "answerDocument",
              "session",
              "sessionId",
              "job",
              "questionId",
              "candidateDocument",
            ].includes(key)
              ? ids.get(value) || value
              : value;
          };
          const mapped = remap(c);
          this.store.putCourse({
            ...mapped.course,
            id,
            name: `${c.course.name} · 恢复`,
            historical: false,
            numberFloor: c.nextNumbers,
            backupHistoricalSummary: c.historicalSummary || null,
          });
          for (const q of mapped.questions) {
            q.archiveRefs = (
              c.questions.find((item) => item.id === q.id).archiveRefs || []
            )
              .map((ref) => archiveRefs.get(ref))
              .filter(Boolean);
            this.store.putQuestion(id, q, q.origin || "bank");
          }
          for (const d of mapped.documents) {
            const asset = c.assets.find((a) => ids.get(a.document) === d.id);
            d.file = null;
            if (asset) {
              const folder = path.join(this.store.dataDir, "uploads");
              fs.mkdirSync(folder, { recursive: true });
              d.file = path.join(folder, d.id + d.ext);
              writeNew(
                d.file,
                Buffer.from(blobMap.get(asset.blob).base64, "base64"),
              );
            }
            this.store.put("documents", { ...d, course: id });
          }
          for (const e of mapped.events)
            this.store.putEvent({ ...e, course: id });
          for (const s of mapped.sessions) {
            if (
              s.sourceContext &&
              !mapped.documents.some((d) => d.id === s.sourceContext.document)
            ) {
              s.backupSourceContext = s.sourceContext;
              delete s.sourceContext;
            }
            this.store.put("sessions", { ...s, course: id });
          }
          for (const b of mapped.batches) this.store.putBatch(id, b);
          for (const j of mapped.jobs)
            this.store.put("jobs", {
              ...j,
              course: id,
              ...(j.status === "running"
                ? {
                    status: "failed",
                    error: "备份中的读取任务已暂停，可以重新读取资料。",
                  }
                : {}),
            });
          for (const batch of mapped.imports)
            this.store.put("imports", {
              ...batch,
              course: id,
              stopped: true,
              files: batch.files.map((file) =>
                [
                  "waiting",
                  "saving",
                  "queued",
                  "reading",
                  "organizing",
                ].includes(file.status)
                  ? {
                      ...file,
                      status: "cancelled",
                      error: "备份中的整理已暂停，可主动重试。",
                    }
                  : file,
              ),
            });
          for (const row of mapped.aiResults) {
            const target = row.target.startsWith("document:")
              ? `document:${ids.get(row.target.slice(9)) || row.target.slice(9)}`
              : row.target;
            const record = row.result;
            let fingerprint = hash(
              Buffer.from(`restored-stale:${id}:${record.fingerprint}`),
            );
            if (row.current)
              try {
                fingerprint = this.aiPreview(id, target, row.scope).fingerprint;
              } catch {}
            this.trainingAI.repository.save(id, target, row.scope, {
              ...record,
              fingerprint,
            });
          }
          for (const row of mapped.aiAnnotations) {
            const target = row.target.startsWith("document:")
              ? `document:${ids.get(row.target.slice(9)) || row.target.slice(9)}`
              : row.target;
            this.trainingAI.repository.saveAnnotation(
              id,
              target,
              row.scope,
              row.annotation,
            );
          }
          this.store.markDirty(id);
          result.courses.push({ id, name: `${c.course.name} · 恢复` });
        }
        this.store.db
          .prepare("INSERT INTO backup_restore_receipts VALUES (?,?)")
          .run(token, JSON.stringify(result));
      });
    } catch (error) {
      for (const file of created) fs.rmSync(file, { force: true });
      for (const folder of new Set(archiveDirs)) {
        try {
          fs.rmdirSync(folder);
          fs.rmdirSync(path.dirname(folder));
        } catch {}
      }
      throw error;
    }
    for (const c of result.courses)
      try {
        this.store.materialize(c.id);
      } catch {
        result.warnings.push(`${c.name}的数据已恢复，学习档案导出待重试。`);
      }
    this.store.db
      .prepare("UPDATE backup_restore_receipts SET data=? WHERE token=?")
      .run(JSON.stringify(result), token);
    try {
      fs.rmSync(filename, { force: true });
    } catch {}
    return result;
  }
}
