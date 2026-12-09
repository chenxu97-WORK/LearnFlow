import { inspectQuestion } from "../questions/quality.mjs";

export function reviewWorkbook(store, course) {
  const profile = store.course(course);
  const questions = new Map(store.questions(course).map((q) => [q.id, q]));
  const activeRoots = new Set();
  const activeStems = new Set();
  const stemKey = (q) => String(q.stem || "").replace(/\s+/g, "");
  for (const session of store.list("sessions", course)) {
    if (session.status !== "active") continue;
    for (const id of session.questions) {
      const q = questions.get(id);
      if (q) {
        activeRoots.add(q.parent || q.id);
        activeStems.add(stemKey(q));
      }
    }
  }
  const entries = new Map();
  for (const e of store.events(course)) {
    if (
      e.conflict ||
      !["correct", "wrong"].includes(e.result) ||
      (e.result !== "wrong" && !e.hesitant)
    )
      continue;
    const q = questions.get(e.question);
    const key = q?.parent || e.question;
    const entry = entries.get(key) || {
      id: key,
      wrong: false,
      hesitant: false,
    };
    entry.wrong ||= e.result === "wrong";
    entry.hesitant ||= Boolean(e.hesitant);
    entry.question = q;
    entries.set(key, entry);
  }
  const practice = [], answers = [];
  for (const [index, entry] of [...entries.values()].entries()) {
    const q = entry.question;
    const root = questions.get(entry.id);
    const tags = [entry.wrong && "曾答错", entry.hesitant && "曾标记不确定"].filter(Boolean).join(" · ");
    const heading = { level: 3, text: `${index + 1}. ${entry.id} · ${tags}` };
    practice.push(heading, q?.stem || q?.title || "历史记录缺少题干",
      ...(q?.options || []).map((o) => `${o.key}. ${o.text}`),
      `出处：${q?.source || "题源待补充"}`, "我的作答：________");
    answers.push(heading);
    if (activeRoots.has(entry.id) || (q && activeStems.has(stemKey(q))))
      answers.push("本题在进行中的练习里，提交后可重新导出答案。");
    else if (
      !q?.verified ||
      !q.answer ||
      q.pending ||
      inspectQuestion(q).blocked ||
      (root && inspectQuestion(root).blocked)
    )
      answers.push("题目或参考答案待核对。");
    else
      answers.push(
        `参考答案：${q.answer}`,
        q.analysis,
        q.knowledge,
      );
  }
  const name = profile.subject || profile.name;
  const paragraphs = [
    { level: 1, text: `${name} · 错题与不确定题复习册` },
    `收录本课程已批改记录中曾答错或曾标记不确定的题目，共 ${entries.size} 题。同一原题合并，后来答对的题目也保留。`,
    { level: 2, text: "自测" }, ...practice,
    { level: 2, text: "答案与解析", newPage: true }, ...answers,
  ].filter(Boolean).map((item) => typeof item === "string" ? { text: item } : item);
  const text = paragraphs.map((p) => (p.level ? "#".repeat(p.level) + " " : "") +
    p.text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")).join("\n\n");
  return { text: text + "\n", name, paragraphs };
}
