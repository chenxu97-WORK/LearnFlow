import fs from "node:fs";
import path from "node:path";
import { Store } from "./modules/training/storage/store.mjs";
import { Study } from "./modules/training/practice/service.mjs";
import { Documents } from "./modules/training/materials/documents.mjs";
import { auditArchive } from "./modules/training/archive/legacy.mjs";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [command = "help", ...args] = process.argv.slice(2);
const courseAt = args.indexOf("--course");
const fileAt = args.indexOf("--file");
const idAt = args.indexOf("--id");
const store = new Store(root);
store.initialize();
const course =
  courseAt >= 0 ? args[courseAt + 1] : store.setting("activeCourse");
const study = new Study(store);
try {
  let result;
  if (command === "home") {
    const h = study.home(course);
    result = {
      course: h.course,
      counts: h.counts,
      warnings: h.warnings,
      archiveUpdated: h.archiveUpdated,
      nextNumbers: h.nextNumbers,
      report: {
        total: h.report.total,
        correct: h.report.correct,
        hesitant: h.report.hesitant,
        ungraded: h.report.ungraded,
        conflicts: h.report.conflicts,
      },
      sessions: h.sessions.map((s) => ({
        id: s.id,
        batch: s.batch,
        status: s.status,
        count: s.questions.length,
      })),
      queue: h.queue.slice(0, 5),
      audit: h.audit,
    };
  } else if (command === "audit") result = auditArchive(root);
  else if (command === "search")
    result = study.search(course, { q: args[0] || "" });
  else if (command === "report") result = study.report(course);
  else if (command === "schedule") result = study.schedule(course);
  else if (command === "courses") result = store.courses();
  else if (command === "import") {
    if (fileAt < 0) throw new Error("需要 --file 题目.json");
    const input = JSON.parse(fs.readFileSync(args[fileAt + 1], "utf8"));
    result = study.importQuestions(
      course,
      Array.isArray(input) ? input : input.questions,
    );
  } else if (command === "start")
    result = study.startSession(course, {
      mode: args.includes("--exam")
        ? "exam"
        : args.includes("--review")
          ? "review"
          : "practice",
      ids: idAt >= 0 ? args[idAt + 1].split(",") : [],
    });
  else if (command === "submit") {
    if (fileAt < 0 || idAt < 0)
      throw new Error("需要 --id 练习ID --file 作答.json");
    result = study.completeSession(
      course,
      args[idAt + 1],
      JSON.parse(fs.readFileSync(args[fileAt + 1], "utf8")),
    );
  } else if (command === "verify") {
    if (fileAt < 0 || idAt < 0)
      throw new Error("需要 --id T编号 --file 核验题目.json");
    result = study.verify(
      course,
      args[idAt + 1],
      JSON.parse(fs.readFileSync(args[fileAt + 1], "utf8")),
    );
  } else if (command === "set-course") {
    if (fileAt < 0) throw new Error("需要 --file 目标.json");
    result = study.updateCourse(
      course,
      JSON.parse(fs.readFileSync(args[fileAt + 1], "utf8")),
    );
  } else if (command === "source-import") {
    if (fileAt < 0) throw new Error("需要 --file 原始资料");
    const file = args[fileAt + 1];
    result = new Documents(store).upload(course, {
      name: path.basename(file),
      base64: fs.readFileSync(file).toString("base64"),
    });
  } else if (command === "source-detail") {
    if (idAt < 0) throw new Error("需要 --id 资料ID");
    result = new Documents(store).detail(course, args[idAt + 1]);
  } else if (command === "source-search") {
    result = new Documents(store).search(course, args[0] || "");
  } else if (command === "extract") {
    if (idAt < 0) throw new Error("需要 --id 资料ID");
    const documents = new Documents(store);
    const job = documents.startExtract(
      course,
      args[idAt + 1],
      args.includes("--ocr"),
    );
    while (store.get("jobs", job.id).status === "running")
      await new Promise((resolve) => setTimeout(resolve, 200));
    result = store.get("jobs", job.id);
    await documents.close();
    if (result.status === "failed") process.exitCode = 1;
  } else if (command === "sources")
    result = new Documents(store).catalog(course);
  else if (command === "export") result = study.exportData(course);
  else
    result = {
      usage: [
        "node app/cli.mjs home|courses|audit|report|schedule|sources [--course 课程ID]",
        "node app/cli.mjs search 关键词 [--course 课程ID]",
        "node app/cli.mjs import --file 题目.json [--course 课程ID]",
        "node app/cli.mjs start --id T01,T02 [--review|--exam] [--course 课程ID]",
        "node app/cli.mjs submit --id 练习ID --file 作答.json [--course 课程ID]",
        "node app/cli.mjs verify --id T编号 --file 核验题目.json [--course 课程ID]",
        "node app/cli.mjs export [--course 课程ID]",
        "node app/cli.mjs set-course --file 目标.json [--course 课程ID]",
        "node app/cli.mjs source-import --file 资料文件 [--course 课程ID]",
        "node app/cli.mjs source-detail --id 资料ID [--course 课程ID]",
        "node app/cli.mjs source-search 关键词 [--course 课程ID]",
        "node app/cli.mjs extract --id 资料ID [--ocr] [--course 课程ID]",
      ],
    };
  console.log(JSON.stringify(result, null, 2));
  if (command === "audit" && result.some((i) => i.severity === "error"))
    process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  store.close();
}
