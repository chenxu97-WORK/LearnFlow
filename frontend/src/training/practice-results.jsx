import { useState } from "react";
import { Button, Card, Form } from "../components/antd.jsx";
function ResultExplanation({ question: q, result: r, onVerify }) {
  const options = (
    <details className="answer-detail">
      <summary>看看完整选项</summary>
      {q.options.map((option) => (
        <p key={option.key}>
          {option.key}. {option.text}
        </p>
      ))}
      <p className="source">{q.source}</p>
    </details>
  );
  if (r.result === "ungraded")
    return (
      <div className="answer">
        <p>作答已保存。这道题还需要对照资料确认答案。</p>
        {options}
        <Button
          type="button"
          className="secondary"
          data-verify={q.id}
          onClick={() => onVerify(q)}
          variant="outline-primary"
        >
          核对答案
        </Button>
      </div>
    );
  const analysis = r.analysis || "这道题暂无选项解析。";
  const firstParagraph = analysis.split(/\n\s*\n/)[0];
  const brief =
    firstParagraph.length > 200
      ? firstParagraph.slice(0, 200) + "…"
      : firstParagraph;
  return (
    <div className={`answer ${r.result === "wrong" ? "wrong" : ""}`}>
      <div className="result-title">
        {r.result === "correct" ? "答对了" : "这题答错了"}
        {r.hesitant ? " · 这题不太确定" : ""}
      </div>
      <p>
        你的答案 {r.answer || "未作答"} · 正确答案 {r.expected}
      </p>
      <div className="prose">{brief}</div>
      <details className="answer-detail">
        <summary>看全部选项说明和知识点</summary>
        <h3>每个选项为什么对或错</h3>
        <div className="prose">{analysis}</div>
        <h3>相关知识点</h3>
        <div className="prose">
          {r.knowledge || "这道旧题没有单独保存完整知识点。"}
        </div>
      </details>
      {options}
    </div>
  );
}

function ReviewSummary({ entries, formatDate }) {
  const outcome = (result, hesitant) =>
    result === "correct"
      ? hesitant
        ? "答对但不确定"
        : "答对"
      : result === "wrong"
        ? "答错"
        : "待核对";
  const rows = entries.map((item, rowsIndex) => {
    const previous = item.previous
      ? `上次${outcome(item.previous.result, item.previous.hesitant)}`
      : "首次可比记录";
    return (
      <li key={item.key + previous + rowsIndex}>
        <strong>
          {item.concept}
          {item.ability ? " · " + item.ability : ""}
        </strong>
        <div>
          {previous} → 本次{outcome(item.result, item.hesitant)}
        </div>
        <small>
          {item.due
            ? "提交时建议下次复习：" + formatDate(item.due)
            : "本题暂不更新复习安排"}
        </small>
      </li>
    );
  });
  const keys = [...new Set(entries.map((item) => item.key))];
  return (
    <Card className="panel review-recap">
      <h2>本次复习小结</h2>
      <ul>{rows}</ul>
      <Button
        className="button secondary"
        href={`#review?focus=${encodeURIComponent(keys.join(","))}`}
        as="a"
        variant="outline-primary"
      >
        返回复习安排
      </Button>
    </Card>
  );
}

function QuestionResult({ question, result, onExplain, onReflect, onVerify }) {
  const [reason, setReason] = useState(result.errorReason || "");
  const graded = ["wrong", "correct"].includes(result.result);
  return (
    <Card className="panel result-question">
      <h2>{question.stem}</h2>
      <p className="subtle">
        你的答案 {result.answer || "未作答"} ·{" "}
        {result.result === "correct"
          ? "答对了"
          : result.result === "ungraded"
            ? "答案还需要确认"
            : `正确答案 ${result.expected}`}
        {result.hesitant && " · 这题不太确定"}
      </p>
      <ResultExplanation
        question={question}
        result={result}
        onVerify={onVerify}
      />
      {result.result === "wrong" && (
        <>
          <p className="note">这次哪里卡住了？可以选一个，也可以跳过。</p>
          <div
            className="actions reason-options"
            role="group"
            aria-label="这道题的错因"
          >
            {[
              "概念没分清",
              "公式用错了",
              "算错了",
              "漏选或多选",
              "题意看漏了",
            ].map((text) => (
              <Button
                key={text}
                variant="outline-primary"
                data-reason={text}
                onClick={() => {
                  setReason(text);
                  onReflect(question.id, text);
                }}
              >
                {text}
              </Button>
            ))}
          </div>
        </>
      )}
      {graded && (
        <>
          <label className="field">
            <span>给自己留一句提醒（选填）</span>
            <Form.Control
              id={`reflection-${question.id}`}
              maxLength={300}
              placeholder="例如：先看清题目问的是什么"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <Button
            variant="outline-primary"
            data-reflect={question.id}
            onClick={() => onReflect(question.id, reason)}
          >
            保存提醒
          </Button>
          <Button variant="outline-primary" onClick={() => onExplain(question)}>
            换个方式讲讲
          </Button>
        </>
      )}
    </Card>
  );
}

export function PracticeResults({
  session,
  onReview,
  onHome,
  onAnother,
  formatDate,
  ...actions
}) {
  const results = new Map(
    session.results.map((result) => [result.question, result]),
  );
  const correct = session.results.filter(
    (result) => result.result === "correct",
  ).length;
  const review = session.results.filter((result) =>
    ["wrong", "ungraded"].includes(result.result),
  );
  return (
    <>
      <div className="heading">
        <div>
          <h1>这一组做完了</h1>
          <p className="subtle">
            {session.results.length} 道题，答对 {correct} 道。
          </p>
        </div>
      </div>
      {session.mode === "review" && session.reviewRecap ? (
        <ReviewSummary entries={session.reviewRecap} formatDate={formatDate} />
      ) : (
        <Card className="panel welcome">
          <h2>
            {review.length
              ? `有 ${review.length} 道题可以再看一看`
              : "这组题都答对了"}
          </h2>
          <p>
            {review.length
              ? "看看答案说明，找到容易混淆的地方。"
              : "之后还可以用新的题目确认一下。"}
          </p>
          {review.length > 0 && (
            <Button
              data-review-wrong
              onClick={() => onReview(review.map((r) => r.question))}
            >
              从这些题开始复习
            </Button>
          )}
        </Card>
      )}
      <div className="practice">
        {session.questions.map((question) => (
          <QuestionResult
            key={question.id}
            question={question}
            result={results.get(question.id)}
            {...actions}
          />
        ))}
      </div>
      <div className="actions">
        <Button data-home onClick={onHome}>
          {session.sourceContext ? "回到这份资料" : "今天先到这里"}
        </Button>
        <Button data-another variant="outline-primary" onClick={onAnother}>
          {session.sourceContext ? "继续练这份资料" : "再练一组"}
        </Button>
      </div>
    </>
  );
}
