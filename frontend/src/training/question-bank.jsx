import React, { useLayoutEffect, useMemo, useState } from "react";
import { LearningConfigProvider } from "../components/antd.jsx";
import {
  Button,
  Card,
  Empty,
  Input,
  Pagination,
  Progress,
  Segmented,
  Select,
  Space,
  Tag,
} from "antd";

const types = {
  single: "单选题",
  multiple: "多选题",
  indefinite: "不定项选择题",
  judgment: "判断题",
  unspecified: "待确认题型",
};
const axes = {
  paper: "全部",
  chapter: "按章节",
  topic: "按专题",
  type: "按题型",
};
export function isPaper(doc) {
  return Boolean(
    doc.isPaper ||
    doc.category === "paper" ||
    ["chapter", "monthly", "mock"].includes(doc.kind) ||
    (doc.progress?.total &&
      !["guide", "answers", "support"].includes(doc.kind)),
  );
}
function titleFor(axis, value) {
  if (axis === "type") return types[value] || types.unspecified;
  return value === "未标注"
    ? axis === "topic"
      ? "待归类专题"
      : "待归类章节"
    : value;
}

function GroupCard({ group, practice, classify, detail, paperPractice }) {
  const { doc, rows, title } = group;
  const ready = rows.filter((q) => q.ready);
  const practiceRows = doc ? ready : rows;
  const [part, setPart] = useState(0);
  const segment = Math.min(
    part,
    Math.max(0, Math.ceil(ready.length / 100) - 1),
  );
  const batch = ready.slice(segment * 100, segment * 100 + 100);
  const progress = doc?.progress;
  const progressPercent = progress?.total
    ? Math.round((progress.completed / progress.total) * 100)
    : 0;
  const sourceDocument =
    doc?.id || rows.find((row) => row.documents.length)?.documents[0];
  const counts = new Map();
  for (const row of rows) counts.set(row.type, (counts.get(row.type) || 0) + 1);
  return (
    <Card
      title={
        <div className="bank-card-title">
          <span>{title}</span>
          <Tag>{doc ? "题集" : `${rows.length} 题`}</Tag>
        </div>
      }
      className="bank-card" data-bank-key={group.key || title}
    >
      <p className="bank-card-summary">
        {doc
          ? `${doc.kind === "other" ? "习题与试卷" : doc.label} · 已练 ${progress.completed} / ${progress.total} 题`
          : `共 ${rows.length} 题 · ${ready.length} 题可练`}
      </p>
      {progress?.total > 0 && (
        <div className="bank-card-progress" aria-label={`已练 ${progress.completed} / ${progress.total} 题`}>
          <Progress
            percent={progressPercent}
            size="small"
            showInfo={false}
          />
          <span>{progressPercent}%</span>
        </div>
      )}
      <Space wrap size={[6, 6]} className="bank-card-tags">
        {Array.from(counts, ([type, n]) => (
          <Tag key={type}>
            {types[type] || types.unspecified} {n}
          </Tag>
        ))}
      </Space>
      {progress?.held > 0 && (
        <Tag color="orange" className="bank-held-tag">
          {progress.held} 题待核对
        </Tag>
      )}
      {progress?.active && (
        <p>
          草稿已答 {progress.active.answered} / {progress.active.total} 题
        </p>
      )}
      <Space wrap className="bank-actions">
        {sourceDocument ? (
          <>
            {progress?.active && (
              <Button
                type="primary"
                onClick={() => paperPractice(sourceDocument, "resume")}
              >
                继续上次
              </Button>
            )}
            <Button
              type="primary"
              disabled={
                !practiceRows.length ||
                Boolean(progress?.held > 0 && !progress?.ready)
              }
              onClick={() => {
                if (doc) paperPractice(sourceDocument, "quick");
                else
                  practice(
                    "practice",
                    practiceRows.map((q) => q.id),
                  );
              }}
            >
              {progress?.held || (doc && progress?.total > 500) || !doc
                ? `练习这组 ${practiceRows.length} 题`
                : doc.kind === "chapter"
                  ? "整章练习"
                  : "整卷练习"}
            </Button>
            {doc && <Button onClick={() => detail(doc.id)}>查看题集</Button>}
          </>
        ) : (
          <>
            {ready.length > 100 && (
              <Select
                aria-label="选择练习范围"
                value={segment}
                onChange={setPart}
                options={Array.from(
                  { length: Math.ceil(ready.length / 100) },
                  (_, i) => ({
                    value: i,
                    label: `第 ${i * 100 + 1}–${Math.min(ready.length, (i + 1) * 100)} 题`,
                  }),
                )}
              />
            )}
            <Button
              type="primary"
              disabled={!ready.length}
              onClick={() =>
                practice(
                  "practice",
                  batch.map((q) => q.id),
                )
              }
            >
              练习这组 {batch.length} 题
            </Button>
          </>
        )}
        {!!rows.length && (
          <Button type="link" onClick={() => classify(title, rows)}>
            整理分类
          </Button>
        )}
      </Space>
    </Card>
  );
}

export function Bank({
  rows,
  docs,
  query,
  restore,
  onRemember,
  upload,
  structured,
  exam,
  ...actions
}) {
  const [axis, setAxis] = useState(restore?.axis ?? (query ? "topic" : "paper"));
  const [needle, setNeedle] = useState(restore?.needle ?? query);
  const [filters, setFilters] = useState(restore?.filters ?? {});
  const [page, setPage] = useState(restore?.page ?? 1);
  useLayoutEffect(() => {
    if (!restore) return;
    window.scrollTo(0, restore.scroll);
    document.querySelector(`[data-bank-key="${CSS.escape(restore.group)}"]`)?.classList.add("return-location");
  }, [restore]);
  const papers = useMemo(() => docs.filter(isPaper), [docs]);
  const readyQuestionCount = useMemo(
    () => new Set(rows.filter((row) => row.ready).map((row) => row.parent || row.id)).size,
    [rows],
  );
  const hasActiveFilters = Boolean(
    needle.trim() || Object.values(filters).some(Boolean) || axis !== "paper",
  );
  const options = useMemo(
    () =>
      Object.fromEntries(
        ["chapter", "topic", "type"].map((key) => [
          key,
          [...new Set(rows.map((row) => row[key]))]
            .sort((a, b) => a.localeCompare(b, "zh-CN", { numeric: true }))
            .map((value) => ({ value, label: titleFor(key, value) })),
        ]),
      ),
    [rows],
  );
  const groups = useMemo(() => {
    const grouped = new Map();
    const paperRows = new Map(papers.map((d) => [d.id, []]));
    const searched = needle.trim().toLowerCase();
    const matches = (text) => String(text).toLowerCase().includes(searched);
    for (const q of rows) {
      if (
        Object.entries(filters).some(
          ([key, value]) => value && value !== q[key],
        )
      )
        continue;
      const owners = q.documents.filter((id) => paperRows.has(id));
      if (axis === "paper" && owners.length) {
        for (const id of owners) paperRows.get(id).push(q);
        continue;
      }
      const key = axis === "paper" ? "chapter" : axis;
      const title =
        axis === "paper" && q.collection ? q.collection : titleFor(key, q[key]);
      if (!matches([title, q.chapter, q.topic, types[q.type]].join(" ")))
        continue;
      const groupKey = JSON.stringify([
        axis === "paper" && q.collection ? "collection" : key,
        title,
      ]);
      if (!grouped.has(groupKey))
        grouped.set(groupKey, { key: groupKey, title, rows: [] });
      grouped.get(groupKey).rows.push(q);
    }
    const cards = [...grouped.values()].sort((a, b) =>
      a.title.localeCompare(b.title, "zh-CN", { numeric: true }),
    );
    if (axis !== "paper") return cards;
    const chapterNumber = searched.match(/^(?:第\s*)?(\d+)\s*章$/)?.[1];
    const narrowed = Object.values(filters).some(Boolean);
    return [
      ...papers.flatMap((doc) => {
        const matchesTitle =
          matches(doc.title) ||
          matches(doc.label) ||
          Boolean(
            chapterNumber &&
            doc.chapterStart <= Number(chapterNumber) &&
            doc.chapterEnd >= Number(chapterNumber),
          );
        const members = paperRows
          .get(doc.id)
          .filter(
            (q) =>
              matchesTitle ||
              matches([q.chapter, q.topic, types[q.type]].join(" ")),
          );
        if (!members.length && (narrowed || !matchesTitle)) return [];
        return [
          {
            title: doc.title,
            doc,
            rows: members,
            key: doc.id,
          },
        ];
      }),
      ...cards,
    ];
  }, [axis, filters, needle, papers, rows]);
  return (
    <LearningConfigProvider>
      <div className="heading bank-heading">
        <div>
          <h1>测试题库</h1>
          <p className="subtle">
            {papers.length > 0
              ? `${papers.length} 个题集 · ${readyQuestionCount} 道可练题`
              : `${readyQuestionCount} 道可练题 · 可按章节、专题或题型浏览`}
          </p>
        </div>
        <Space wrap className="bank-primary-actions">
          <Button onClick={exam}>模拟考试</Button>
          <Button onClick={structured}>批量粘贴题目</Button>
          <Button type="primary" onClick={upload}>
            批量添加文件
          </Button>
        </Space>
      </div>
      <div id="import-tasks"></div>
      <Card className="bank-toolbar">
        <div className="bank-toolbar-layout">
          <Segmented
            aria-label="题组浏览方式"
            value={axis}
            options={Object.entries(axes).map(([value, label]) => ({
              value,
              label,
            }))}
            onChange={(value) => {
              setAxis(value);
              setFilters({});
              setPage(1);
            }}
          />
          <Space wrap className="bank-filters">
            <Input.Search
              allowClear
              aria-label="搜索题集"
              placeholder="搜索题集、章节或专题"
              value={needle}
              onChange={(e) => {
                setNeedle(e.target.value);
                setPage(1);
              }}
            />
            {Object.entries({
              chapter: "章节",
              topic: "专题",
              type: "题型",
            }).map(([key, label]) => (
              <Select
                key={key}
                aria-label={label}
                placeholder={label}
                allowClear
                showSearch
                optionFilterProp="label"
                style={{ width: 160 }}
                options={options[key]}
                value={filters[key]}
                onChange={(value) => {
                  setFilters({ ...filters, [key]: value });
                  setPage(1);
                }}
              />
            ))}
          </Space>
        </div>
      </Card>
      <div className="bank-results-bar" aria-live="polite">
        <span>找到 <strong>{groups.length}</strong> 个题组</span>
        {hasActiveFilters && (
          <Button
            type="link"
            onClick={() => {
              setAxis("paper");
              setNeedle("");
              setFilters({});
              setPage(1);
            }}
          >
            清空筛选
          </Button>
        )}
      </div>
      <div key={JSON.stringify([axis, filters, page])} className="bank-grid results-enter"
        onClickCapture={(event) => {
          const card = event.target.closest("[data-bank-key]");
          if (card && event.target.closest("button")) onRemember({ axis, needle, filters, page, group: card.dataset.bankKey, scroll: window.scrollY });
        }}>
        {groups.slice((page - 1) * 12, page * 12).map((g) => (
          <GroupCard key={axis + (g.key || g.title)} group={g} {...actions} />
        ))}
      </div>
      {!groups.length && (
        <Empty description="没有匹配的题组，可调整筛选或批量添加文件" />
      )}
      {groups.length > 12 && (
        <Pagination
          current={page}
          pageSize={12}
          total={groups.length}
          showSizeChanger={false}
          onChange={setPage}
        />
      )}
    </LearningConfigProvider>
  );
}
