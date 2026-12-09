import React, { useLayoutEffect, useRef, useState } from "react";
import { Empty, Input, Pagination, Select } from "antd";
import { Button, LearningConfigProvider } from "../components/antd.jsx";

const pageSize = 20;
const types = {
  single: "单选题",
  multiple: "多选题",
  indefinite: "不定项选择题",
  judgment: "判断题",
};
export function reviewReason(row) {
  if (row.priority === 3)
    return row.consecutiveErrors
      ? `连续答错 ${row.consecutiveErrors} 次`
      : "连续答错";
  if (row.lastResult === "wrong") return "上次答错";
  return row.hesitant ? "答对但不确定" : "间隔回顾";
}

export function ReviewList({ title, rows, focus, launch, formatDate }) {
  const targetIndex = rows.findIndex((r) => focus.has(r.key));
  const [open, setOpen] = useState(targetIndex >= 0);
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("all");
  const [page, setPage] = useState(
    targetIndex < 0 ? 1 : Math.floor(targetIndex / pageSize) + 1,
  );
  const body = useRef(null);
  useLayoutEffect(() => {
    body.current
      ?.querySelector(".return-location")
      ?.scrollIntoView({ block: "center" });
  }, []);
  const matches = rows.filter(
    (r) =>
      (priority === "all" || r.priority === priority) &&
      [r.concept, r.ability, types[r.questionType]]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const groups = new Map();
  for (const item of matches.slice((page - 1) * pageSize, page * pageSize)) {
    if (!groups.has(item.concept)) groups.set(item.concept, []);
    groups.get(item.concept).push(item);
  }
  const row = (r) => (
    <div
      className={`review-line${focus.has(r.key) ? " return-location" : ""}`}
      key={r.key}
      data-review-key={r.key}
    >
      <div>
        <strong>{r.concept}</strong>
        <div className="meta">
          {[types[r.questionType], r.ability, reviewReason(r)]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <div className="subtle">
        {r.eligible ? formatDate(r.due) : r.unavailableReason || "暂无可练题目"}
      </div>
      {r.eligible && (
        <Button
          variant="outline-primary"
          data-review={r.question}
          onClick={() => launch("review", [r.question])}
        >
          {r.dueNow ? "练这道题" : "提前练习"}
        </Button>
      )}
    </div>
  );
  return (
    <LearningConfigProvider>
      <details
        className="panel review-queue"
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary>
          {title}（{rows.length} 项）
        </summary>
        {open && (
          <div ref={body}>
            <div className="review-filters">
              <Input
                allowClear
                aria-label="搜索复习考点"
                placeholder="搜索考点或题型"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
              <Select
                aria-label="筛选推荐原因"
                value={priority}
                options={[
                  "全部原因",
                  "间隔回顾",
                  "答对但不确定",
                  "上次答错",
                  "连续答错",
                ].map((label, i) => ({ label, value: i ? i - 1 : "all" }))}
                onChange={(value) => {
                  setPriority(value);
                  setPage(1);
                }}
              />
            </div>
            {[...groups].map(([concept, items]) =>
              items.length === 1 ? (
                row(items[0])
              ) : (
                <details
                  key={concept}
                  className="review-concept"
                  open={items.some((item) => focus.has(item.key)) || undefined}
                >
                  <summary>
                    {concept} · 本页 {items.length} 项
                  </summary>
                  {items.map(row)}
                </details>
              ),
            )}
            {!matches.length && <Empty description="没有匹配的复习项目" />}
            <Pagination
              current={page}
              pageSize={pageSize}
              total={matches.length}
              showSizeChanger={false}
              onChange={setPage}
              showTotal={(total) => `共 ${total} 项`}
            />
          </div>
        )}
      </details>
    </LearningConfigProvider>
  );
}
