import React from "react";
import {
  Alert,
  Button,
  Card,
  Progress,
  Space,
  Tag,
  Typography,
} from "antd";
import {
  ArrowRightOutlined,
  BookOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  ReadOutlined,
  RiseOutlined,
} from "@ant-design/icons";
import { LearningConfigProvider } from "../components/antd.jsx";
import { renderComponent } from "../components/view.jsx";
import "./home.scss";

const { Text, Title } = Typography;

function MetricCard({ icon: Icon, label, value, unit, href, action }) {
  return (
    <Card className="home-metric" bordered={false}>
      <div className="home-metric-heading">
        <span className="home-metric-icon" aria-hidden="true"><Icon /></span>
        <Text type="secondary">{label}</Text>
      </div>
      <div className="home-metric-value">
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
      <a className="home-metric-link" href={href}>
        {action}<ArrowRightOutlined aria-hidden="true" />
      </a>
    </Card>
  );
}

function HomeDashboard({
  firstVisit,
  subject,
  title,
  message,
  action,
  actionType,
  active,
  recommendation,
  counts,
  report,
  completed,
  recentReading,
  warnings,
  onAction,
  onCompleted,
}) {
  const answered = active
    ? active.questions.filter((question) => active.drafts?.[question.id]?.answer).length
    : 0;
  const total = active?.questions.length || 0;
  const practicePercent = total ? Math.round((answered / total) * 100) : 0;
  const readingHref = recentReading
    ? `#document/${recentReading.id}?page=${recentReading.lastReadPage}`
    : "#sources";
  const alternateHref = counts.ready > 0 ? "#questions" : "#sources";
  const alternateLabel = counts.ready > 0 ? "浏览题库" : "查看学习资料";

  return (
    <LearningConfigProvider>
      <div className={`home-dashboard${firstVisit ? " home-first-visit" : ""}`}>
        <header className="home-page-heading">
          <div>
            <Text className="home-eyebrow">学习空间</Text>
            <Title level={1}>今天学什么</Title>
            <Text type="secondary">{subject || "先选定培训主题，开始整理学习内容。"}</Text>
          </div>
        </header>

        {warnings.map((warning, index) => (
          <Alert
            key={`${warning}-${index}`}
            className="home-warning"
            type="warning"
            showIcon
            message={warning}
            action={<Button type="link" href="#settings">查看课程设置</Button>}
          />
        ))}

        <Card className="home-hero" bordered={false}>
          <div className="home-hero-copy">
            <Space size={8} className="home-hero-label">
              {active ? <ClockCircleOutlined /> : <RiseOutlined />}
              <span>{active ? "进行中的练习" : "今天的学习建议"}</span>
            </Space>
            <Title level={2}>{title}</Title>
            <p className="home-hero-message">{message}</p>
            <Space size={12} wrap>
              <Button type="primary" size="large" onClick={onAction}>
                {action}<ArrowRightOutlined />
              </Button>
              <Button type="link" href={alternateHref}>{alternateLabel}</Button>
            </Space>
          </div>
          <div className="home-hero-progress">
            {active ? (
              <>
                <Progress
                  type="circle"
                  percent={practicePercent}
                  size={112}
                  strokeWidth={8}
                  format={() => <span className="home-progress-count">{answered}<small>/{total}</small></span>}
                  aria-label={`本组已作答 ${answered} 道，共 ${total} 道`}
                />
                <Text strong>本组已作答</Text>
                <Text type="secondary">未提交的答案仍保存在练习中</Text>
              </>
            ) : recommendation.count > 0 ? (
              <>
                <div className="home-plan-number">
                  <strong>{recommendation.count}</strong>
                  <span>道题</span>
                </div>
                <Text strong>建议练习</Text>
                {recommendation.reviewCount > 0 && (
                  <Tag color="blue">含 {recommendation.reviewCount} 道回顾题</Tag>
                )}
              </>
            ) : (
              <>
                <BookOutlined className="home-ready-icon" />
                <Text strong>准备好学习内容</Text>
                <Text type="secondary">添加资料或检查题库后即可开始</Text>
              </>
            )}
          </div>
        </Card>

        {(counts.ready || counts.due || counts.documents) > 0 && (
          <section className="home-metrics" aria-label="学习概览">
            <MetricCard icon={CheckCircleOutlined} label="可练习题" value={counts.ready} unit="道" href="#questions" action="进入题库" />
            <MetricCard icon={ClockCircleOutlined} label="待复习" value={counts.due} unit="道" href="#review" action="查看复习" />
            <MetricCard icon={ReadOutlined} label="学习资料" value={counts.documents} unit="份" href="#sources" action="打开资料" />
          </section>
        )}

        <section className="home-next-steps" aria-label="继续上次的学习">
          <Card className="home-reading-card" bordered={false}>
            <div className="home-section-heading">
              <span className="home-section-icon"><BookOutlined /></span>
              <div>
                <Text type="secondary">阅读进度</Text>
                <Title level={3}>继续阅读</Title>
              </div>
            </div>
            {recentReading ? (
              <>
                <p className="home-reading-title">{recentReading.title}</p>
                <Text type="secondary">上次读到第 {recentReading.lastReadPage} 页{recentReading.hasNotes ? " · 已有笔记" : ""}</Text>
                <Button className="home-card-action" type="link" href={readingHref}>
                  回到这一页<ArrowRightOutlined />
                </Button>
              </>
            ) : (
              <>
                <p className="home-reading-title">还没有阅读记录</p>
                <Text type="secondary">打开一份学习资料后，可从这里接着读。</Text>
                <Button className="home-card-action" type="link" href="#sources">
                  打开学习资料<ArrowRightOutlined />
                </Button>
              </>
            )}
          </Card>

          <Card className="home-history-card" bordered={false}>
            <div className="home-section-heading">
              <span className="home-section-icon"><RiseOutlined /></span>
              <div>
                <Text type="secondary">学习回顾</Text>
                <Title level={3}>答题表现</Title>
              </div>
            </div>
            {report.total > 0 ? (
              <>
                <div className="home-history-stats">
                  <div><strong>{report.total}</strong><Text type="secondary">累计作答</Text></div>
                  <div><strong>{report.correct}</strong><Text type="secondary">答对</Text></div>
                  <div><strong>{report.hesitant}</strong><Text type="secondary">标记不确定</Text></div>
                </div>
                <Button className="home-card-action" type="link" href="#report">
                  查看学习情况<ArrowRightOutlined />
                </Button>
              </>
            ) : (
              <>
                <p className="home-reading-title">完成练习后查看答题表现</p>
                <Text type="secondary">错题与不确定题会保留为后续复习线索。</Text>
              </>
            )}
            {completed && (
              <Button className="home-completed-link" type="default" onClick={() => onCompleted(completed.id)}>
                查看上次练习结果
              </Button>
            )}
          </Card>
        </section>
      </div>
    </LearningConfigProvider>
  );
}

export function renderHome(target, props) {
  renderComponent(target, <HomeDashboard {...props} />);
}
