import { hash, normalizeAnswer } from "../archive/legacy.mjs";

const tidy = (text) =>
  text
    .replace(/^\s*内部资料[^\n]*$/gm, "")
    .replace(/^[ \t]*[一二三四][、．.][^\n]*$/gm, "")
    .replace(/\n[ \t]*\n/g, "\n")
    .trim();
const compact = (text) =>
  tidy(text)
    .normalize("NFKC")
    .replace(/[\s，。；、,;？?]/g, "");

// Compare the full stem and every labelled option; similar concepts are not duplicates.
export function exactQuestionKey(question) {
  return hash(
    compact(question.stem || "") +
      "|" +
      (question.options || [])
        .map((option) => `${option.key}:${compact(option.text)}`)
        .join("|"),
  );
}

export function sourceQuestionType(text, answer = "") {
  const label = text.match(/^[\s（(【]*(判断题|判断(?=[）),，])|不定项|单项?选|多项?选)/)?.[1] || "";
  if (label.startsWith("判断")) return "judgment";
  if (label.startsWith("不定项")) return "indefinite";
  if (label.startsWith("单")) return "single";
  if (label.startsWith("多")) return "multiple";
  if (!answer) return "unspecified";
  return answer.length > 1 ? "multiple" : "single";
}

export function readSourceAnswers(doc, { explicitExplanation = false } = {}) {
  const offsets = [];
  let text = "";
  for (const page of doc.pages || []) {
    offsets.push({ offset: text.length, page: page.page });
    text += tidy(page.text) + "\n";
  }
  const pageAt = (index) =>
    offsets.findLast((p) => p.offset <= index)?.page || 1;
  const marks = [
    ...text.matchAll(
      /^[ \t]*(\d{1,3})[ \t]*[.．、]?[ \t]*(?:[（(](?:单项?选|多项?选|不定项|判断)[^）)]*[）)])?\s*(?:【(?:参考)?答案】|(?:参考)?答案[：:]|[.．、]?[ \t]*(?=[A-H](?:[、,，A-H \t]*)(?:\n|$)))[ \t]*([A-H](?:[ \t,，、]*[A-H])*)/gm,
    ),
  ];
  const answers = new Map();
  for (let i = 0; i < marks.length; i++) {
    const mark = marks[i];
    let raw = tidy(
      text.slice(
        mark.index + mark[0].length,
        marks[i + 1]?.index || text.length,
      ),
    );
    const chapter = raw.match(/【知识点】([^\n]+)/)?.[1]?.trim() || "未标注";
    const analysis = tidy(
      raw.includes("【解析】")
        ? raw.split("【解析】").slice(1).join("【解析】")
        : explicitExplanation
          ? ""
          : raw.replace(/【知识点】[^\n]*|【考点】[^\n]*/g, ""),
    );
    const concept =
      raw.match(/【考点】([^\n、]+)/)?.[1]?.trim() ||
      analysis.match(/(?:本题|此题)考查([^。；\n]+)/)?.[1]?.trim() ||
      chapter;
    const preceding = text.slice(0, mark.index);
    const section = [
      ...preceding.matchAll(
        /(?:密押卷|模拟卷|试卷|卷)[（(]([一二三四五六\d]+)[）)]|第([一二三四五六\d]+)套/g,
      ),
    ].at(-1);
    const label = section?.[1] || section?.[2] || "";
    const key = `${label}:${Number(mark[1])}`;
    if (answers.has(key)) {
      answers.set(key, { ambiguous: true });
      continue;
    }
    answers.set(key, {
      answer: normalizeAnswer(mark[2]),
      analysis,
      knowledge: [chapter !== "未标注" ? chapter : "", analysis]
        .filter(Boolean)
        .join("\n\n"),
      chapter,
      concept,
      answerPage: pageAt(mark.index),
      answerEvidence: mark[0].trim(),
      answerFile: doc.id,
      answerName: doc.name,
    });
  }
  return answers;
}

export function parseSourcePaper(doc, answerDoc = null, { allowMissingExplanation = false } = {}) {
  const pages = [];
  let text = "";
  for (const page of doc.pages) {
    pages.push({ offset: text.length, page: page.page });
    const cleaned = tidy(page.text).replace(
      new RegExp(
        `^(?:${page.page})[ \\t]*\\n|\\n[ \\t]*${page.page}[ \\t]*$`,
        "g",
      ),
      "",
    );
    text += `${cleaned}\n`;
  }
  const pageAt = (offset) =>
    pages.findLast((p) => p.offset <= offset)?.page || 1;
  const sections = [];
  for (const match of text.matchAll(
    /^.*(?:密押卷|模拟卷|试卷|卷)[（(]([一二三四五六\d]+)[）)].*$/gm,
  )) {
    if (!sections.some((s) => s.label === match[1]))
      sections.push({ label: match[1], offset: match.index });
  }
  if (!sections.length) sections.push({ label: "", offset: 0 });
  const output = [];
  const issues = [];
  for (let section = 0; section < sections.length; section++) {
    const { label, offset } = sections[section];
    const body = text.slice(
      offset,
      sections[section + 1]?.offset || text.length,
    );
    const boundary = body.search(/参考\s*答\s*案/);
    const questions = boundary < 0 ? body : body.slice(0, boundary);
    const answersText = boundary < 0 ? "" : body.slice(boundary);
    const answerMarks = [
      ...answersText.matchAll(
        /^[ \t]*(\d{1,3})[ \t]*[.．]?[ \t]*(?:[（(](?:单项?选|多项?选|不定项|判断)[^）)]*[）)])?\s*【答案】[ \t]*([A-H](?:[ \t,，、]*[A-H])*)/gm,
      ),
    ];
    const answers = new Map();
    for (let i = 0; i < answerMarks.length; i++) {
      const mark = answerMarks[i];
      const raw = tidy(
        answersText.slice(
          mark.index + mark[0].length,
          answerMarks[i + 1]?.index || answersText.length,
        ),
      );
      const fields = [...raw.matchAll(/【(知识点|考点|解析)】/g)];
      const metadata = {};
      for (let f = 0; f < fields.length; f++)
        metadata[fields[f][1]] = tidy(
          raw.slice(
            fields[f].index + fields[f][0].length,
            fields[f + 1]?.index || raw.length,
          ),
        );
      const analysis = metadata.解析 || (!allowMissingExplanation && !fields.length ? raw : "");
      const concept =
        metadata.考点?.split(/[、，]/)[0].trim() ||
        analysis.match(/(?:本题|此题)考查([^。；\n]+)/)?.[1]?.trim() ||
        metadata.知识点 ||
        "";
      answers.set(Number(mark[1]), {
        answer: normalizeAnswer(mark[2]),
        analysis,
        concept,
        chapter: metadata.知识点 || "未标注",
        knowledge: [metadata.知识点, metadata.考点, analysis]
          .filter(Boolean)
          .join("\n\n"),
        answerPage: pageAt(offset + boundary + mark.index),
        answerEvidence: mark[0].trim(),
      });
    }
    const answerOptions = { explicitExplanation: allowMissingExplanation };
    const external = answerDoc ? readSourceAnswers(answerDoc, answerOptions) : null;
    const simpleLocal = boundary >= 0 ? readSourceAnswers(doc, answerOptions) : new Map();
    let expectedNumber = 1;
    const marks = [
      ...questions.matchAll(
        /^[ \t]*(\d{1,3})(?:[.．、][ \t]*|[ \t]*(?=[（(](?:单项?选|多项?选|不定项|判断))|[ \t]+(?=[\p{Script=Han}]))/gmu,
      ),
    ].filter(
      (mark) => Number(mark[1]) === expectedNumber && Boolean(expectedNumber++),
    );
    const seen = new Set();
    for (let i = 0; i < marks.length; i++) {
      const mark = marks[i];
      const number = Number(mark[1]);
      const raw = tidy(
        questions.slice(
          mark.index + mark[0].length,
          marks[i + 1]?.index || questions.length,
        ),
      )
        .replace(/^[^\n]*(?:测试卷|月月考|押题集|密押卷)[^\n]*$/gm, "")
        .replace(/^[ \t]*(?:【冯老师】|老师】|【冯)[ \t]*$/gm, "")
        .trim();
      const options = [...raw.matchAll(/(?:^|\n)[ \t]*([A-H])[.．、][ \t]*/g)];
      if (seen.has(number)) continue;
      seen.add(number);
      const stem = tidy(raw.slice(0, options[0]?.index ?? raw.length))
        .replace(/^[（(](?:单项?选|多项?选|不定项|判断)[^）)]*[）)]/, "")
        .trim();
      const externalAnswer = external?.get(`${label}:${number}`) ||
        (sections.length === 1 ? external?.get(`:${number}`) : null);
      const localAnswer = answers.get(number) || simpleLocal.get(`${label}:${number}`);
      const conflict = externalAnswer?.answer && localAnswer?.answer &&
        externalAnswer.answer !== localAnswer.answer;
      const q = {
        key: `${doc.fingerprint}:${label}:${number}`,
        section: label,
        originalNumber: number,
        page: pageAt(offset + mark.index),
        stem,
        options: options.map((option, n) => ({
          key: option[1],
          text: tidy(
            raw.slice(
              option.index + option[0].length,
              options[n + 1]?.index || raw.length,
            ),
          ),
        })),
        ...(externalAnswer || localAnswer),
      };
      if (q.ambiguous) {
        delete q.answer;
        delete q.analysis;
        delete q.knowledge;
      }
      q.questionType = sourceQuestionType(raw, q.answer);
      q.source = `《${doc.name}》${label ? `卷（${label}）` : ""}第${number}题，第${q.page}页；${q.answerName ? `参考答案《${q.answerName}》` : "参考答案"}第${q.answerPage || "待核对"}页`;
      q.sourceFile = doc.id;
      q.sourcePage = q.page;
      q.sourceType = "reference";
      q.ability = "原题练习";
      q.concept ||= q.stem.replace(/[（(][^）)]*[）)]/g, "").slice(0, 45);
      q.title = q.concept;
      const reasons = [];
      const endPage = pageAt(
        offset + (marks[i + 1]?.index || questions.length),
      );
      if (
        (doc.pages || []).some(
          (page) =>
            page.page >= q.page &&
            page.page <= endPage &&
            page.confidence != null &&
            page.confidence < 85,
        )
      )
        reasons.push("题目有些字识别不清，请对照原文确认");
      const answerPages = (answerDoc || doc).pages || [];
      if (
        q.answerPage &&
        answerPages.some(
          (page) =>
            page.page === q.answerPage &&
            page.confidence != null &&
            page.confidence < 85,
        )
      )
        reasons.push("答案有些字识别不清，请对照原文确认");
      if (conflict)
        reasons.push("试卷内与独立答案表的参考答案不一致");
      if (!q.answer || (!allowMissingExplanation && (!q.analysis || !q.knowledge)))
        reasons.push("参考答案或解析还需核对");
      if (allowMissingExplanation && q.answer) {
        q.answerOnly = !q.analysis || !q.knowledge;
        const evidencePage = (q.answerFile && q.answerFile !== doc.id ? answerDoc : doc)?.pages.find((page) => page.page === q.answerPage);
        if (!q.answerEvidence || !evidencePage?.text.includes(q.answerEvidence))
          reasons.push("参考答案无法定位到原文");
      }
      if (
        q.options.length < 2 ||
        q.options.map((o) => o.key).join("") !==
          "ABCDEFGH".slice(0, q.options.length) ||
        q.options.some((o) => !o.text)
      )
        reasons.push("选项没有读取完整");
      if (
        q.answer &&
        ([...q.answer].some((k) => !q.options.some((o) => o.key === k)) ||
          (["single", "judgment"].includes(q.questionType) && q.answer.length !== 1))
      )
        reasons.push("参考答案与选项不对应");
      if (q.questionType === "judgment" && q.options.length !== 2)
        reasons.push("判断题须有两个选项");
      if (/如图|下图|下表|见图|见表|根据图|根据表/.test(q.stem))
        reasons.push("题目包含图表，需要对照原卷");
      if (
        !q.stem ||
        /\uFFFD|【答案】|参考\s*答案/.test(
          q.stem + q.options.map((o) => o.text).join(""),
        )
      )
        reasons.push("题目内容还需核对");
      q.reviewReasons = reasons;
      if (reasons.length)
        issues.push({
          key: q.key,
          number,
          section: label,
          page: q.page,
          reason: reasons.join("；"),
        });
      output.push(q);
    }
  }
  const expected = text.match(/题量[：:]\s*(\d+)/)?.[1];
  if (expected && sections.length === 1 && output.length !== Number(expected))
    issues.push({
      reason: `原卷标有 ${expected} 题，目前整理出 ${output.length} 题，请对照目录检查。`,
    });
  return { questions: output, issues };
}
