// Only evaluate numeric arithmetic, never source text as JavaScript.
function arithmetic(text) {
  const tokens =
    text
      .replaceAll("％", "%")
      .replaceAll("×", "*")
      .replaceAll("÷", "/")
      .replaceAll("−", "-")
      .replaceAll("（", "(")
      .replaceAll("）", ")")
      .match(/\d+(?:\.\d+)?%?|[()+*/√-]/g) || [];
  let at = 0;
  const factor = () => {
    const token = tokens[at++];
    if (token === "√") return Math.sqrt(factor());
    if (token === "+") return factor();
    if (token === "-") return -factor();
    if (token === "(") {
      const value = sum();
      if (tokens[at++] !== ")") throw Error();
      return value;
    }
    if (!/^\d/.test(token || "")) throw Error();
    return parseFloat(token) / (token.endsWith("%") ? 100 : 1);
  };
  const product = () => {
    let value = factor();
    while (["*", "/"].includes(tokens[at])) {
      const op = tokens[at++];
      const right = factor();
      value = op === "*" ? value * right : value / right;
    }
    return value;
  };
  const sum = () => {
    let value = product();
    while (["+", "-"].includes(tokens[at])) {
      const op = tokens[at++];
      const right = product();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  };
  const value = sum();
  if (at !== tokens.length || !Number.isFinite(value)) throw Error();
  return value;
}

export function inspectQuestion(q) {
  const structural = [];
  const checks = [];
  const options = q.options || [];
  if (
    !q.stem?.trim() ||
    options.length < 2 ||
    options.some((o) => !o.text?.trim()) ||
    new Set(options.map((o) => o.key)).size !== options.length ||
    options.map((o) => o.key).join("") !==
      "ABCDEFGH".slice(0, options.length) ||
    options.some((o) => !/^[A-H]$/.test(o.key))
  )
    structural.push("题目或选项没有读取完整");
  if (
    q.answer &&
    ([...q.answer].some((key) => !options.some((o) => o.key === key)) ||
      (["single", "judgment"].includes(q.questionType) && q.answer.length !== 1))
  )
    structural.push("参考答案与题目选项不对应");
  if (q.conflict || q.result === "abnormal")
    structural.push("这道题的历史记录有疑问");
  const body = [q.stem, ...options.map((o) => o.text)].join("\n");
  if (/\uFFFD|【答案】|参考\s*答案/.test(body))
    structural.push("题目混入了其他文字，需要检查");
  if (/如图|下图|下表|见图|见表|根据图|根据表/.test(q.stem || ""))
    checks.push("题目可能需要图表，请对照原卷");
  if (q.verified && (!q.answer || (!q.answerOnly && (!q.analysis?.trim() || !q.knowledge?.trim()))))
    checks.push("参考答案或说明还需补全");
  for (const match of String(q.analysis || "").matchAll(
    /([\d.％%+\-−×÷*/()（）\s√]+)[=＝]([+\-−]?\d+(?:\.\d+)?[％%]?(?:\s*[+\-−×÷*/]\s*\d+(?:\.\d+)?[％%]?)*)/g,
  )) {
    if (
      !/[+\-−×÷*/]/.test(match[1]) ||
      !/[\d)%％][ \t]*[+\-−×÷*/]/.test(match[1])
    )
      continue;
    if (/[\p{L}\p{N}_^]/u.test(String(q.analysis || "")[match.index - 1] || ""))
      continue;
    try {
      const actual = arithmetic(match[1]);
      const expected = arithmetic(match[2]);
      const decimals = (match[2].match(/\.(\d+)/)?.[1] || "").length;
      const rounding = /[×÷*/]/.test(match[2])
        ? 0.00001
        : (0.5 * 10 ** -decimals) / (/[％%]$/.test(match[2]) ? 100 : 1);
      if (
        Math.abs(actual - expected) >
        Math.max(rounding + 0.00000001, Math.abs(expected) * 0.002)
      ) {
        checks.push("计算步骤可能有出入，请对照原卷");
        break;
      }
    } catch {
      /* Incomplete expressions require visual review, not guessed corrections. */
    }
  }
  const manual =
    q.quality?.state === "held"
      ? [q.quality.reason || "这道题已标记为有疑问"]
      : [];
  const reasons = [
    ...new Set([
      ...structural,
      ...(q.quality?.state === "checked" ? [] : checks),
      ...manual,
    ]),
  ];
  return {
    state: reasons.length
      ? "held"
      : q.quality?.state === "checked"
        ? "checked"
        : "screened",
    blocked: reasons.length > 0,
    reasons,
  };
}

export function questionReady(q) {
  return Boolean(
    q?.complete && q.verified && q.answer && !inspectQuestion(q).blocked,
  );
}
