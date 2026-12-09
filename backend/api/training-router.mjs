import { reviewWorkbook } from "../modules/training/review/export.mjs";
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { requireValue } from "../platform/validation.mjs";
import { publicQuestion } from "../modules/training/questions/validation.mjs";
import { auditArchive } from "../modules/training/archive/legacy.mjs";
import { backupLimits } from "../modules/training/index.mjs";

export function createApiRouter({
  root,
  store,
  study,
  documents,
  materials,
  imports,
  models,
  modelSettings,
  trainingAI,
  documentQA,
  reading,
  fullBackup,
  send,
  readBytes,
  readBody,
  csrf,
}) {
  return async function routeApi(req, res, { url, route, boundPort }) {
    const expectedOrigin = `http://127.0.0.1:${boundPort}`;
    if (route.startsWith("/api/")) {
      if (req.method !== "GET") {
        requireValue(
          req.headers["x-study-token"] === csrf,
          "请刷新页面后重试",
          403,
        );
        if (req.headers.origin)
          requireValue(
            [expectedOrigin, `http://localhost:${boundPort}`].includes(
              req.headers.origin,
            ),
            "请求来源无效",
            403,
          );
      }
      const course =
        url.searchParams.get("course") || store.setting("activeCourse");
      const binaryMatch = route.match(
        /^\/api\/imports\/([\w-]+)\/files\/([\w-]+)$/,
      );
      const input =
        req.method === "GET"
          ? null
          : binaryMatch || route === "/api/backup/preview"
            ? await readBytes(
                req,
                route === "/api/backup/preview"
                  ? backupLimits.upload
                  : 30 * 1024 * 1024,
              )
            : await readBody(req);
      const p = Object.fromEntries(url.searchParams);
      if (route === "/api/bootstrap" && req.method === "GET")
        return send(res, 200, {
          token: csrf,
          activeCourse: store.setting("activeCourse"),
          courses: store.courses(),
        });
      if (route === "/api/platform/models" && req.method === "GET")
        return send(res, 200, models.status());
      if (route === "/api/platform/models/configuration") {
        if (req.method === "GET") return send(res, 200, modelSettings.status());
        if (req.method === "POST")
          return send(res, 200, modelSettings.save(input));
      }
      if (route === "/api/platform/models/workflows") {
        if (req.method === "GET")
          return send(res, 200, modelSettings.workflowStatus());
        if (req.method === "POST")
          return send(res, 200, modelSettings.saveWorkflows(input));
      }
      if (route === "/api/platform/models/prompts") {
        if (req.method === "GET")
          return send(res, 200, modelSettings.promptStatus());
        if (req.method === "POST")
          return send(res, 200, modelSettings.savePrompt(input));
      }
      if (route === "/api/platform/models/prompts/polish" && req.method === "POST")
        return send(res, 200, await trainingAI.polishPrompt(input));
      if (route === "/api/platform/models/prompts/test" && req.method === "POST")
        return send(
          res,
          200,
          await trainingAI.tryPrompt(input?.id, input?.prompt),
        );
      if (route === "/api/platform/ocr") {
        if (req.method === "GET") return send(res, 200, documents.ocrStatus());
        if (req.method === "POST")
          return send(res, 200, await documents.configureOcr(input));
      }
      const modelCheckMatch = route.match(
        /^\/api\/platform\/models\/([\w.-]+)\/check$/,
      );
      if (modelCheckMatch && req.method === "POST")
        return send(res, 200, await models.check(modelCheckMatch[1]));
      study.course(course);
      const readingDocument = route.match(
        /^\/api\/training\/documents\/([\w-]+)\/reading$/,
      );
      if (readingDocument) {
        if (req.method === "GET")
          return send(
            res,
            200,
            reading.get(course, readingDocument[1], p.page),
          );
        if (req.method === "POST")
          return send(
            res,
            200,
            input.action === "practice"
              ? reading.practice(course, readingDocument[1], input)
              : reading.save(course, readingDocument[1], input),
          );
      }
      const qaDocument = route.match(
        /^\/api\/training\/documents\/([\w-]+)\/qa$/,
      );
      if (
        (qaDocument || route === "/api/training/qa") &&
        ["GET", "POST"].includes(req.method)
      ) {
        const id = qaDocument
          ? qaDocument[1]
          : p.scope === "course"
            ? { scope: "course" }
            : (p.documents || "").split(",").filter(Boolean);
        if (req.method === "GET")
          return send(res, 200, documentQA.status(course, id));
        if (input?.action === "preview")
          return send(res, 200, documentQA.prepare(course, id, input));
        if (input?.action === "source")
          return send(res, 200, documentQA.source(course, id, input));
        requireValue(input?.action === "ask", "请选择提问或查看出处。");
        if (input.stream === true) {
          res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" });
          res.flushHeaders();
          const write = (event) => {
            if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
          };
          try {
            const answer = await documentQA.ask(course, id, input, write);
            write({ type: "result", answer });
          } catch (error) {
            write({ type: "error", message: error.status ? error.message : "回答中断，请重试。" });
          } finally { res.end(); }
          return;
        }
        try {
          return send(res, 200, await documentQA.ask(course, id, input));
        } catch (error) {
          if (error.code === "MODEL_RATE_LIMIT")
            return send(res, 429, {
              error:
                "现在提问的人有点多。问题已保留，稍后点“重试这次提问”即可。",
            });
          throw error;
        }
      }
      if (route === "/api/backup/full" && req.method === "GET")
        return send(res, 200, fullBackup.export(course, p.scope === "all"), {
          "Content-Type": "application/gzip",
          "Content-Disposition":
            'attachment; filename="training-full-backup.json.gz"',
        });
      if (route === "/api/backup/preview" && req.method === "POST")
        return send(res, 200, fullBackup.preview(input));
      if (route === "/api/backup/restore" && req.method === "POST")
        return send(res, 201, fullBackup.restore(input?.token));
      const aiDocument = route.match(
        /^\/api\/training\/documents\/([\w-]+)\/ai$/,
      );
      const aiExplanation = route.match(
        /^\/api\/training\/sessions\/([\w-]+)\/questions\/(T\d+)\/ai$/,
      );
      if (
        (aiDocument || aiExplanation) &&
        ["GET", "POST"].includes(req.method)
      ) {
        const target = aiDocument
          ? { document: aiDocument[1] }
          : { session: aiExplanation[1], question: aiExplanation[2] };
        if (req.method === "GET")
          return send(res, 200, trainingAI.saved(course, target, p));
        if (input?.action === "annotation")
          return send(res, 200, trainingAI.annotate(course, target, input));
        if (input?.action === "practice")
          return send(res, 201, trainingAI.practice(course, target, input));
        return send(
          res,
          200,
          input?.preview === true
            ? trainingAI.prepare(course, target, input)
            : await trainingAI.run(course, target, input),
        );
      }
      if (route === "/api/imports") {
        if (req.method === "GET") return send(res, 200, imports.list(course));
        if (req.method === "POST")
          return send(res, 201, imports.create(course, input));
      }
      if (binaryMatch && req.method === "POST")
        return send(
          res,
          201,
          imports.upload(course, binaryMatch[1], binaryMatch[2], input),
        );
      const importMatch = route.match(
        /^\/api\/imports\/([\w-]+)(?:\/(action))?$/,
      );
      if (importMatch) {
        if (req.method === "GET")
          return send(
            res,
            200,
            imports.public(imports.get(course, importMatch[1])),
          );
        if (req.method === "POST" && importMatch[2] === "action")
          return send(res, 200, imports.action(course, importMatch[1], input));
      }
      if (route === "/api/home" && req.method === "GET")
        return send(res, 200, study.home(course));
      if (route === "/api/course" && req.method === "POST")
        return send(res, 200, study.updateCourse(course, input));
      if (route === "/api/course/select" && req.method === "POST") {
        study.course(input.id);
        store.setting("activeCourse", input.id);
        return send(res, 200, { id: input.id });
      }
      if (route === "/api/course/new" && req.method === "POST") {
        const id = `course-${randomBytes(8).toString("hex")}`;
        store.putCourse({
          id,
          name: String(input.name || "新培训课程").slice(0, 120),
          subject: "",
          mode: "exam",
          confirmed: false,
          historical: false,
          examDate: null,
        });
        return send(res, 201, store.course(id));
      }
      if (route === "/api/questions/catalog" && req.method === "GET")
        return send(res, 200, study.bankCatalog(course));
      if (route === "/api/questions/classify" && req.method === "POST")
        return send(res, 200, study.classifyGroup(course, input));
      if (route === "/api/questions" && req.method === "GET")
        return send(res, 200, study.search(course, p));
      const questionMatch = route.match(
        /^\/api\/questions\/(T\d+)(?:\/(verify|archive|metadata|quality))?$/,
      );
      if (questionMatch) {
        const q = store.question(course, questionMatch[1]);
        requireValue(q, "题目不存在", 404);
        if (req.method === "POST" && questionMatch[2] === "quality")
          return send(res, 200, materials.setQuality(course, q.id, input));
        if (req.method === "POST" && questionMatch[2] === "verify")
          return send(res, 200, study.verify(course, q.id, input));
        if (req.method === "POST" && questionMatch[2] === "metadata")
          return send(res, 200, study.metadata(course, q.id, input));
        if (req.method === "GET" && questionMatch[2] === "archive") {
          requireValue(
            q.archiveRefs?.length || q.file,
            "没有关联历史档案",
            404,
          );
          const reference = q.archiveRefs?.[0] || q.file;
          const target = path.resolve(root, "学习档案", reference);
          requireValue(
            target.startsWith(path.resolve(root, "学习档案") + path.sep),
            "档案路径无效",
          );
          return send(res, 200, {
            file: reference,
            text: fs.readFileSync(target, "utf8"),
          });
        }
        if (req.method === "GET") return send(res, 200, publicQuestion(q));
      }
      if (route === "/api/questions/import" && req.method === "POST")
        return send(res, 201, study.importQuestions(course, input.questions));
      if (route === "/api/sessions" && req.method === "POST")
        return send(res, 201, study.startSession(course, input));
      const sessionMatch = route.match(
        /^\/api\/sessions\/([\w-]+)(?:\/(draft|submit|reflection))?$/,
      );
      if (sessionMatch) {
        if (req.method === "POST" && sessionMatch[2] === "reflection")
          return send(res, 200, study.reflect(course, sessionMatch[1], input));
        if (req.method === "GET") {
          const session = study.session(sessionMatch[1], course);
          const view = study.sessionPublic(session);
          if (session.mode === "review" && session.status === "completed" && !view.reviewRecap)
            view.reviewRecap = study.reviewRecap(session);
          return send(res, 200, view);
        }
        if (req.method === "POST" && sessionMatch[2] === "draft")
          return send(res, 200, {
            id: study.saveDraft(
              course,
              sessionMatch[1],
              input.drafts,
              input.position,
            ),
          });
        if (req.method === "POST" && sessionMatch[2] === "submit")
          return send(
            res,
            200,
            study.completeSession(course, sessionMatch[1], input.drafts),
          );
      }
      if (route === "/api/schedule" && req.method === "GET")
        return send(res, 200, p.view === "overview" ? study.reviewOverview(course) : study.schedule(course));
      if (route === "/api/report/ai" && req.method === "POST")
        return send(res, 200, await trainingAI.runReport(course, input ?? {}));
      if (route === "/api/report" && req.method === "GET") {
        const statistics = study.report(course, p.mode || "all", p.period || "all");
        return send(res, 200, {
          ...statistics,
          ai: trainingAI.savedReport(course, p, statistics),
        });
      }
      if (route === "/api/audit" && req.method === "GET")
        return send(res, 200, auditArchive(root));
      if (route === "/api/documents" && req.method === "GET")
        return send(res, 200, materials.catalog(course));
      if (route === "/api/documents" && req.method === "POST")
        return send(res, 201, documents.upload(course, input));
      if (route === "/api/documents/search" && req.method === "GET")
        return send(res, 200, documents.search(course, p.q, p.scope));
      const documentMatch = route.match(
        /^\/api\/documents\/([\w-]+)(?:\/(extract|verify|file|practice|review|candidate|delete))?$/,
      );
      if (documentMatch) {
        const id = documentMatch[1];
        if (documentMatch[2] === "delete" && req.method === "POST")
          return send(res, 200, materials.removeDocument(course, id));
        if (documentMatch[2] === "candidate" && req.method === "POST")
          return send(res, 200, materials.confirmCandidate(course, id, input));
        if (documentMatch[2] === "practice" && req.method === "POST")
          return send(res, 201, materials.start(course, id, input));
        if (documentMatch[2] === "review" && req.method === "POST")
          return send(res, 200, materials.review(course, id, input.key));
        if (req.method === "GET" && documentMatch[2] === "file") {
          const doc = documents.get(course, id);
          requireValue(
            doc.file && fs.existsSync(doc.file),
            "原始资料需重新导入，已恢复的提取文本仍可查看",
            404,
          );
          return send(res, 200, fs.readFileSync(doc.file), {
            "Content-Type":
              doc.ext === ".pdf"
                ? "application/pdf"
                : "application/octet-stream",
            "Content-Disposition": `${p.view === "1" && doc.ext === ".pdf" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(doc.name)}`,
          });
        }
        if (req.method === "GET")
          return send(res, 200, materials.detail(course, id, p.section || ""));
        if (req.method === "POST" && documentMatch[2] === "extract")
          return send(
            res,
            202,
            documents.startExtract(course, id, Boolean(input.ocr)),
          );
        if (req.method === "POST" && documentMatch[2] === "verify")
          return send(res, 200, documents.verify(course, id, input));
      }
      if (route === "/api/jobs" && req.method === "GET")
        return send(res, 200, store.list("jobs", course));
      if (route === "/api/review/workbook" && req.method === "GET") {
        const format = p.format || "md";
        requireValue(["md", "docx"].includes(format), "请选择 Word 或 Markdown 格式。");
        const workbook = reviewWorkbook(store, course);
        const word = format === "docx";
        const body = word ? await (await import("../modules/training/review/word.mjs")).wordWorkbook(workbook) : workbook.text;
        return send(res, 200, body, {
          "Content-Type": word ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(workbook.name + "-错题与不确定题." + format)}`,
        });
      }
      if (route === "/api/export" && req.method === "GET") {
        const data = study.exportData(course);
        if (p.format === "anki") {
          const safe = (s) =>
            String(s || "")
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;")
              .replace(/[\r\n]+/g, "<br>")
              .replace(/\t/g, " ");
          const lines = data.questions
            .filter(
              (q) =>
                q.verified && q.complete && !q.pending && q.status === "graded",
            )
            .map((q) =>
              [
                safe(
                  `${q.id}\n${q.stem}\n${q.options.map((o) => `${o.key}. ${o.text}`).join("\n")}`,
                ),
                safe(
                  `${q.answer}\n${q.analysis}\n${q.knowledge}\n出处 ${q.source}`,
                ),
                safe(q.concept || q.ability),
              ].join("\t"),
            );
          return send(
            res,
            200,
            "#separator:Tab\n#html:true\n#tags column:3\n#columns:Front\tBack\tTags\n" +
              lines.join("\n"),
            {
              "Content-Type": "text/tab-separated-values; charset=utf-8",
              "Content-Disposition": 'attachment; filename="anki.tsv"',
            },
          );
        }
        if (p.format === "markdown") {
          const report = study.report(course, p.mode || "all", p.period || "all");
          const modeName = { practice: "日常练习", review: "错题复习", exam: "模拟考试" }[p.mode] || "所有练习";
          const text = `# ${data.course.subject || data.course.name}\n\n范围：${report.start ? report.start + " 至 " + report.end : "全部时间"} · ${modeName}。\n\n有效作答 ${report.total} 次，涉及 ${report.uniqueQuestions} 道原题，答对 ${report.correct} 次，正确率 ${report.total ? (100 * report.correct / report.total).toFixed(1) + "%" : "—"}。答对但不确定 ${report.hesitantCorrect} 次，答错且不确定 ${report.hesitantWrong} 次。异常 ${report.abnormal} 次，记录冲突 ${report.conflicts} 次，待批改 ${report.ungraded} 次。\n\n| 考点 | 正确/总数 | 犹豫 |\n|---|---:|---:|\n${report.byConcept.map((g) => `| ${g.name.replace(/\|/g, "/")} | ${g.correct}/${g.total} | ${g.hesitant} |`).join("\n")}\n\n${report.scope}\n`;
          return send(res, 200, text, {
            "Content-Type": "text/markdown; charset=utf-8",
            "Content-Disposition": 'attachment; filename="report.md"',
          });
        }
        return send(res, 200, data, {
          "Content-Disposition": 'attachment; filename="study-backup.json"',
        });
      }
      if (route === "/api/backup/import" && req.method === "POST") {
        requireValue(
          input.version === 1 &&
            Array.isArray(input.questions) &&
            Array.isArray(input.events),
          "备份格式不支持",
        );
        requireValue(
          input.questions.length <= 10000 && input.events.length <= 100000,
          "备份超过当前容量",
        );
        const id = `restore-${randomBytes(8).toString("hex")}`;
        store.transaction(() => {
          store.putCourse({
            ...input.course,
            id,
            name: `${input.course?.name || "学习备份"} · 恢复`,
            historical: false,
          });
          for (const q of input.questions) {
            requireValue(
              /^T\d+$/.test(q.id) && Array.isArray(q.options),
              "备份题目结构错误",
            );
            store.putQuestion(id, q, q.origin || "bank");
          }
          for (const e of input.events) {
            requireValue(
              store.question(id, e.question) &&
                [
                  "correct",
                  "wrong",
                  "ungraded",
                  "abnormal",
                  "conflict",
                ].includes(e.result),
              "备份作答记录结构错误",
            );
            store.putEvent({ ...e, course: id, id: `restore:${id}:${e.id}` });
          }
          for (const s of input.sessions || []) {
            requireValue(
              Array.isArray(s.questions) &&
                s.questions.every((qid) => store.question(id, qid)),
              "备份练习结构错误",
            );
            store.put("sessions", {
              ...s,
              id: `restore-${id}-${s.id}`,
              course: id,
            });
          }
          for (const b of input.batches || []) {
            requireValue(
              Number.isInteger(b.number) &&
                b.number > 0 &&
                Array.isArray(b.questions) &&
                b.questions.every((qid) => store.question(id, qid)),
              "备份批次结构错误",
            );
            store.putBatch(id, {
              ...b,
              sessionId: `restore-${id}-${b.sessionId}`,
            });
          }
          for (const d of input.documents || []) {
            requireValue(
              typeof d.id === "string" &&
                /^[\w-]+$/.test(d.id) &&
                Array.isArray(d.pages),
              "备份资料结构错误",
            );
            store.put("documents", {
              ...d,
              id: `${id}-${d.id}`,
              course: id,
              file: null,
              note: "原始文件需重新导入，提取文本与页码已恢复。",
            });
          }
          store.markDirty(id);
        });
        store.materialize(id);
        return send(res, 201, { id });
      }
      return send(res, 404, { error: "功能路径不存在" });
    }
  };
}
