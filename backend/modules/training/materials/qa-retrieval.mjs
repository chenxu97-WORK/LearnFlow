// All offsets refer to the original extracted page, never to model-written text.
export function compact(value) {
  return value.normalize("NFKC").toLowerCase().replace(/\s/g, "");
}

function mapped(text) {
  let normalized = "",
    offset = 0;
  const positions = [];
  for (const ch of text) {
    const value = compact(ch);
    normalized += value;
    for (let i = 0; i < value.length; i++)
      positions.push({ start: offset, end: offset + ch.length });
    offset += ch.length;
  }
  return { normalized, positions };
}

export function originalQuote(text, anchor) {
  if (typeof anchor !== "string" || compact(anchor).length < 2) return null;
  const { normalized, positions } = mapped(text);
  const needle = compact(anchor);
  const index = normalized.indexOf(needle);
  if (index < 0) return null;
  return text.slice(
    positions[index].start,
    positions[index + needle.length - 1].end,
  );
}

const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const stop = new Set([
  "什么",
  "哪些",
  "如何",
  "多少",
  "能否",
  "是否",
  "为什么",
  "怎么",
  "这个",
  "这份",
  "资料",
  "讲义",
  "按照",
  "请问",
  "请",
  "的",
  "和",
  "与",
  "是",
  "在",
  "吗",
  "分别",
  "一下",
  "同时",
  "必须",
]);
function terms(text) {
  const normalized = compact(text);
  const result = [];
  for (const item of segmenter.segment(normalized)) {
    if (item.isWordLike && item.segment.length >= 2 && !stop.has(item.segment))
      result.push("w:" + item.segment);
  }
  for (const match of normalized.matchAll(/[\p{Script=Han}a-z0-9]+/gu))
    for (let i = 0; i < match[0].length - 1; i++) {
      const value = match[0].slice(i, i + 2);
      if (!stop.has(value)) result.push("b:" + value);
    }
  return result;
}

export function retrievePages(pages, question) {
  const chunks = [];
  for (const page of pages) {
    const { normalized, positions } = mapped(page.text);
    for (let start = 0; start < normalized.length; start += 400) {
      const end = Math.min(start + 600, normalized.length);
      if (end - start < 10) continue;
      const text = page.text.slice(
        positions[start].start,
        positions[end - 1].end,
      );
      const tokens = terms(text),
        tf = new Map();
      for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
      chunks.push({ page: page.page, text, tf, length: tokens.length });
      if (end === normalized.length) break;
    }
  }
  if (!chunks.length) return [];
  const query = new Map([...new Set(terms(question))].map((t) => [t, 1]));
  // Generic question-language expansion; no expected answers or exam facts here.
  const groups = [
    ["条件", "具备", "构成", "要素"],
    ["含义", "意思", "定义", "是指"],
    ["区别", "不同", "比较"],
  ];
  for (const group of groups)
    if (group.some((t) => compact(question).includes(t)))
      for (const word of group)
        for (const token of terms(word))
          if (!query.has(token)) query.set(token, 0.6);
  const df = new Map();
  for (const c of chunks)
    for (const t of c.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  const average =
    chunks.reduce((sum, c) => sum + c.length, 0) / chunks.length || 1;
  const ranked = chunks
    .map((c) => {
      let score = 0;
      for (const [t, weight] of query) {
        const n = c.tf.get(t) || 0;
        if (!n) continue;
        const idf = Math.log(
          1 + (chunks.length - df.get(t) + 0.5) / (df.get(t) + 0.5),
        );
        score +=
          (weight * (t.startsWith("w:") ? 2 : 0.3) * idf * n * 2.2) /
          (n + 1.2 * (0.25 + (0.75 * c.length) / average));
      }
      return { ...c, score };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  const counts = new Map(),
    result = [];
  for (const c of ranked) {
    if ((counts.get(c.page) || 0) >= 2) continue;
    counts.set(c.page, (counts.get(c.page) || 0) + 1);
    result.push({
      sourceId: `S${result.length + 1}`,
      page: c.page,
      text: c.text,
    });
    if (result.length === 6) break;
  }
  return result;
}
