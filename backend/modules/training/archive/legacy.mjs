import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export const hash = (value) => createHash("sha256").update(value).digest("hex");
export const clean = (text) =>
  String(text ?? "")
    .replace(/\*\*|`/g, "")
    .replace(/\r/g, "")
    .trim();
export const normalizeId = (text) =>
  `T${Number(String(text).replace(/^T/i, "")).toString().padStart(2, "0")}`;
export const today = (value = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(
    new Date(value),
  );
export const read = (file) =>
  fs.existsSync(file)
    ? fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")
    : "";
export const normalizeText = (text) =>
  clean(text)
    .normalize("NFKC")
    .replace(/[\s\p{P}\p{S}]/gu, "")
    .toLowerCase();

export function parseTsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const headers = (lines.shift() || "").replace(/^\uFEFF/, "").split("\t");
  return lines
    .filter(Boolean)
    .map((line) =>
      Object.fromEntries(
        headers.map((key, i) => [key, line.split("\t")[i] || ""]),
      ),
    );
}

function block(text, label, next) {
  const re = new RegExp(
    `(?:^|\\n)(?:\\d+[.．]\\s*)?${label}\\s*[:：]?\\s*([\\s\\S]*?)(?=\\n(?:\\d+[.．]\\s*)?(?:${next})\\s*[:：]?|$)`,
  );
  return (text.match(re)?.[1] || "").replace(/\n---[\s\S]*$/, "").trim();
}

export function parseOutcome(text) {
  const s = clean(text).replace(/[?？]/g, "?");
  const answer = s.match(
    /(?:正确(?:答案|选项)?|参考答案|标准答案)\s*[:：]?\s*([A-H](?:[\s、,，]*[A-H])*)/i,
  )?.[1];
  const user = s.match(
    /(?:你的答案|用户答案|你选|用户作答)\s*[:：]?\s*([A-H][A-H\s、,，]*\??)/i,
  )?.[1];
  const abnormal =
    /(?:判定|结果)\s*[:：]\s*异常|异常题[，。；]|本题.*(?:作废|不计分)/.test(s);
  let result = null;
  if (abnormal) result = "abnormal";
  else if (answer && user)
    result =
      normalizeAnswer(answer) === normalizeAnswer(user) ? "correct" : "wrong";
  else if (
    /(?:判定|结果)\s*[:：]\s*(?:错题|错误)|错题[+＋]?犹豫|错题[，。；]|答错/.test(
      s,
    )
  )
    result = "wrong";
  else if (/正确但犹豫|(?:判定|结果)\s*[:：]\s*正确/.test(s))
    result = "correct";
  const declared = /(?:判定\s*[:：]\s*|[；;]\s*)(?:错题|错误)/.test(s)
    ? "wrong"
    : /(?:判定\s*[:：]\s*|[；;]\s*)正确/.test(s)
      ? "correct"
      : null;
  const conflict = Boolean(
    result && result !== "abnormal" && declared && result !== declared,
  );
  return {
    answer: normalizeAnswer(answer),
    user: normalizeAnswer(user),
    result: conflict ? "conflict" : result,
    conflict,
    hesitant:
      /正确但犹豫|错题[+＋]犹豫/.test(s) || Boolean(user?.includes("?")),
  };
}

export function normalizeAnswer(value) {
  return [
    ...new Set(
      String(value || "")
        .toUpperCase()
        .match(/[A-H]/g) || [],
    ),
  ]
    .sort()
    .join("");
}

export function extractOptions(text) {
  const result = [];
  const matches = [
    ...text.matchAll(
      /(?:^|\n)\s*([A-H])[.．、:：]\s*([^\n]*(?:\n(?!\s*(?:[A-H][.．、:：]|出处|答案|正确答案|\*\*|#{1,6})).+)*)/g,
    ),
  ];
  for (const match of matches)
    result.push({ key: match[1], text: clean(match[2]) });
  return result;
}

export function parseBatch(text, file = "") {
  const lines = text.split(/\r?\n/);
  const title = clean(
    lines.find((line) => /^#{1,6}\s+B\d+/.test(line))?.replace(/^#+\s*/, "") ||
      path.basename(file),
  );
  const number = Number(
    title.match(/^B(\d+)/)?.[1] || path.basename(file).match(/^B(\d+)/)?.[1],
  );
  const date =
    text
      .slice(0, 1500)
      .match(/(?:日期|截至)\s*[:：]?\s*(20\d{2}-\d{2}-\d{2})/)?.[1] || null;
  const header = clean(lines.slice(0, 10).join("\n"));
  const pending = /状态\s*[:：]\s*待作答/.test(header);
  const score = header.match(/本批(?:得分)?\s*(\d+)\s*\/\s*(\d+)/);
  const headings = [
    ...text.matchAll(
      /^(?:#{1,6}\s+|\*\*)(T\d+)(?!\d)(?:[｜|]([^\n]*?)|\*\*\s*)\r?$/gm,
    ),
  ];
  const entries = [];
  const byId = new Map();
  for (let i = 0; i < headings.length; i++) {
    const heading = headings[i];
    const id = normalizeId(heading[1]);
    const topic = clean(heading[2] || "")
      .replace(/\*+$/, "")
      .trim();
    const raw = text
      .slice(
        heading.index + heading[0].length,
        headings[i + 1]?.index ?? text.length,
      )
      .trim();
    const plain = clean(raw);
    const answerSection = block(
      plain,
      "答案",
      "选项解析|完整知识点|出处|回测安排",
    );
    const evidence = parseOutcome(answerSection);
    const firstAnswer = raw.search(
      /^(?:\*\*)?(?:\d+[.．]\s*)?(?:答案|选项解析|完整知识点)/m,
    );
    const preAnswer = raw.slice(0, firstAnswer < 0 ? raw.length : firstAnswer);
    const source =
      block(plain, "出处", "回测安排|批次统计|本批小结|下一批") ||
      plain.match(/出处\s*[:：]\s*([^\n]+)/)?.[1] ||
      "";
    const questionPart = clean(preAnswer)
      .split(/\n(?:\d+[.．]\s*)?出处\s*[:：]/)[0]
      .trim();
    const firstOption = questionPart.search(/(?:^|\n)\s*[A-H][.．、:：]/);
    const options = extractOptions(questionPart);
    const stem = (
      firstOption < 0 ? questionPart : questionPart.slice(0, firstOption)
    ).trim();
    const complete = Boolean(stem && options.length >= 2);
    const entry = {
      id,
      batch: number,
      title: topic || id,
      stem,
      options,
      source: source.split("\n")[0],
      sourceType: /改编/.test(source)
        ? "adapted"
        : /自编/.test(source)
          ? "original"
          : "reference",
      answer: pending ? "" : evidence.answer,
      user: evidence.user,
      result: pending ? null : evidence.result,
      hesitant: evidence.hesitant,
      conflict: evidence.conflict,
      analysis: pending
        ? ""
        : block(plain, "选项解析", "完整知识点|出处|回测安排"),
      knowledge: pending ? "" : block(plain, "完整知识点", "出处|回测安排"),
      concept:
        topic
          .replace(/^(单选题|多选题|判断题)[·•]?/, "")
          .replace(
            /^(新知识点候选|新子点候选|未做原题回测|间隔回测|回测|新题)$/,
            "",
          ) || "",
      questionType: /多选题/.test(topic)
        ? "multiple"
        : /单选题/.test(topic)
          ? "single"
          : "unspecified",
      chapter:
        source.match(/第[一二三四五六七八九十百\d—–-]+章/)?.[0] || "未标注",
      ability: /计算|反推|比率|指数|金额|乘数/.test(topic + stem)
        ? "计算"
        : /方向|曲线/.test(topic + stem)
          ? "方向判断"
          : "概念辨析",
      pending,
      complete,
      date,
      file,
      line: text.slice(0, heading.index).split("\n").length,
      raw,
    };
    if (byId.has(id)) {
      const existing = byId.get(id);
      if (!existing.complete && complete)
        Object.assign(existing, { stem, options, complete });
      for (const key of [
        "answer",
        "analysis",
        "knowledge",
        "source",
        "user",
        "result",
      ])
        if (!existing[key] && entry[key]) existing[key] = entry[key];
      existing.hesitant ||= entry.hesitant;
    } else {
      entries.push(entry);
      byId.set(id, entry);
    }
  }
  // Early archives store question outlines and answers in Markdown tables.
  const tableRows = lines.filter((line) => /^\|\s*T\d+\s*\|/.test(line));
  for (const line of tableRows) {
    const cells = line.trim().slice(1, -1).split("|").map(clean);
    const id = normalizeId(cells[0]);
    if (byId.has(id)) continue;
    const optionCell = cells.find(
      (cell) => /A[.．]/.test(cell) && /B[.．]/.test(cell),
    );
    const opts = optionCell
      ? extractOptions(optionCell.replace(/[；;]\s*(?=[A-H][.．])/g, "\n"))
      : [];
    const answerRow = tableRows
      .map((l) => l.trim().slice(1, -1).split("|").map(clean))
      .find(
        (c) =>
          normalizeId(c[0]) === id &&
          /^[A-H?？]+$/.test(c[1]) &&
          /^[A-H]+$/.test(c[2]),
      );
    const detail = text.match(new RegExp(`^\\*\\*${id}[：:]([^\\n]+)`, "m"));
    const isSummary = /^[A-H?？]+$/.test(cells[1]);
    const sourceCell = cells.find((c) => /《.*》/.test(c)) || "";
    const titleCell = isSummary ? id : cells[1];
    const evidence = answerRow
      ? {
          answer: normalizeAnswer(answerRow[2]),
          user: normalizeAnswer(answerRow[1]),
          result: /异常/.test(answerRow[3])
            ? "abnormal"
            : normalizeAnswer(answerRow[1]) === normalizeAnswer(answerRow[2])
              ? "correct"
              : "wrong",
          hesitant: /[?？]|犹豫/.test(answerRow[1] + answerRow[3]),
        }
      : parseOutcome(detail?.[1] || "");
    const entry = {
      id,
      batch: number,
      title: titleCell,
      stem: titleCell,
      options: opts,
      source: sourceCell,
      sourceType: /改编/.test(sourceCell) ? "adapted" : "reference",
      ...evidence,
      analysis: detail ? clean(detail[1]) : "",
      knowledge: "",
      concept: titleCell,
      ability: "未标注",
      pending,
      complete: opts.length >= 2,
      date,
      file,
      line: lines.indexOf(line) + 1,
      raw: line,
    };
    entries.push(entry);
    byId.set(id, entry);
  }
  return {
    number,
    title,
    date,
    pending,
    entries,
    score: score
      ? { correct: Number(score[1]), total: Number(score[2]) }
      : null,
    file,
  };
}

export function loadArchive(root) {
  const dir = path.join(root, "学习档案");
  const status = read(path.join(dir, "当前状态.md"));
  const index = parseTsv(read(path.join(dir, "题目索引.tsv")));
  const batchDir = path.join(dir, "批次");
  const batches = fs.existsSync(batchDir)
    ? fs
        .readdirSync(batchDir)
        .filter((f) => /^B\d+.*\.md$/.test(f))
        .sort()
        .map((f) => parseBatch(read(path.join(batchDir, f)), `批次/${f}`))
    : [];
  const cumulative = status.match(
    /累计\s*(\d+)道有效题[，、,]\s*(\d+)正确[、，,]\s*(\d+)错误/,
  );
  return {
    status,
    index,
    batches,
    updated: status.match(/截至\s*(20\d{2}-\d{2}-\d{2})/)?.[1] || null,
    cumulative: cumulative
      ? {
          total: +cumulative[1],
          correct: +cumulative[2],
          wrong: +cumulative[3],
        }
      : null,
  };
}

export function auditArchive(root, archive = loadArchive(root)) {
  const issues = [];
  const add = (severity, code, message, file = "") =>
    issues.push({ severity, code, message, file });
  const indexed = new Map();
  for (const row of archive.index) {
    if (!/^T\d+$/.test(row.T编号 || "")) {
      add("error", "INDEX_ID", "索引含无效题号");
      continue;
    }
    const id = normalizeId(row.T编号);
    if (indexed.has(id)) add("error", "DUPLICATE_ID", `${id} 在索引中重复`);
    indexed.set(id, row);
    for (const ref of (row.批次文件 || "").split(/[;；]/).filter(Boolean)) {
      if (!fs.existsSync(path.join(root, "学习档案", ref)))
        add("error", "BROKEN_LINK", `${id} 的文件不存在`, ref);
    }
  }
  const numbers = [...indexed.keys()].map((id) => +id.slice(1));
  for (let n = 1; n <= Math.max(0, ...numbers); n++)
    if (!indexed.has(normalizeId(`T${n}`)))
      add("warning", "ID_GAP", `索引缺少 ${normalizeId(`T${n}`)}`);
  for (const batch of archive.batches) {
    const text = read(path.join(root, "学习档案", batch.file));
    if (
      batch.pending &&
      /(?:正确答案|参考答案|选项解析)\s*(?:\*\*)?\s*[:：]/.test(text)
    )
      add(
        "error",
        "ANSWER_LEAK",
        `B${batch.number} 待作答题含答案或解析`,
        batch.file,
      );
    for (const q of batch.entries) {
      if (!indexed.has(q.id))
        add(
          "warning",
          "UNINDEXED",
          `${q.id} 在 B${batch.number} 出现但未进入索引`,
          batch.file,
        );
      if (q.complete && !q.source)
        add("warning", "NO_SOURCE", `${q.id} 缺少可识别的出处字段`, batch.file);
      if (q.conflict)
        add(
          "warning",
          "OUTCOME_CONFLICT",
          `${q.id} 的作答字母与文字判定矛盾，统计暂排除此条`,
          batch.file,
        );
    }
    const marked = batch.entries.filter(
      (q) => q.result && q.result !== "abnormal",
    );
    if (
      batch.score &&
      marked.length === batch.entries.length &&
      marked.length
    ) {
      const correct = marked.filter((q) => q.result === "correct").length;
      if (
        correct !== batch.score.correct ||
        marked.length !== batch.score.total
      )
        add(
          "warning",
          "SCORE_MISMATCH",
          `B${batch.number} 摘要 ${batch.score.correct}/${batch.score.total}，逐题证据 ${correct}/${marked.length}`,
          batch.file,
        );
    }
  }
  const examLines = archive.status
    .split("\n")
    .filter((line) => /考试时间|考试日期|考试前排程|准考证/.test(line));
  for (const date of new Set(
    examLines.flatMap((line) => line.match(/20\d{2}-\d{2}-\d{2}/g) || []),
  )) {
    if (date < today())
      add(
        "warning",
        "OLD_EXAM",
        `历史档案考试日期 ${date} 已过，请设置当前课程目标`,
        "当前状态.md",
      );
  }
  return issues;
}
