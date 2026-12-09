import { TrainingDialog } from "./components/training-dialog.jsx";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { App as AntApp } from "antd";
import { PageLoading } from "./components/page-loading.jsx";
import { Button, LearningConfigProvider } from "./components/antd.jsx";
import {
  FolderOpenOutlined as FolderOpen,
  CommentOutlined as ChatBubbleOutline,
  HomeOutlined as Home,
  BarChartOutlined as Insights,
  QuestionCircleOutlined as Quiz,
  RedoOutlined as Replay,
  SettingOutlined as Settings,
  ApiOutlined as ModelSettingsIcon,
} from "@ant-design/icons";
import "antd/dist/reset.css";
import "./app.scss";

const routes = [
  ["home", "今天学什么", Home],
  ["sources", "我的资料", FolderOpen],
  ["questions", "测试题库", Quiz],
  ["review", "错题与复习", Replay],
  ["report", "学习情况", Insights],
  ["models", "模型管理", ModelSettingsIcon],
];

function LearningNavigation() {
  const getRoute = () => location.hash.slice(1).split("?")[0] || "home";
  const [route, setRoute] = useState(getRoute);
  useEffect(() => {
    const update = () => setRoute(getRoute());
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const active = route.startsWith("session/")
    ? "questions"
    : route.startsWith("document/")
      ? "sources"
      : route;
  return (
    <>
      <nav className="learning-nav" aria-label="学习导航">
        {routes
          .filter(([key]) => key !== "settings")
          .map(([key, label, Icon]) => (
            <div className="nav-item" key={key}>
              <a
                href={`#${key}`}
                data-nav={key}
                className={`nav-link${active === key ? " active" : ""}`}
                aria-current={active === key ? "page" : undefined}
              >
                <span className="nav-icon" aria-hidden="true">
                  <Icon />
                </span>
                <span>{label}</span>
              </a>
            </div>
          ))}
      </nav>
      <nav
        className="learning-nav learning-nav-secondary"
        aria-label="设置与管理"
      >
        <div className="nav-item">
          <a
            href="#settings"
            className={`nav-link${active === "settings" ? " active" : ""}`}
            data-nav="settings"
            aria-current={active === "settings" ? "page" : undefined}
          >
            <span className="nav-icon" aria-hidden="true">
              <Settings />
            </span>
            <span>培训主题与备份</span>
          </a>
        </div>
      </nav>
    </>
  );
}

function AppShell() {
  return (
    <div className="learning-app">
      <aside className="learning-sidebar">
        <a className="learning-brand" href="#home" aria-label="回到今天的学习">
          <img className="learning-brand-logo" src="/learnflow-logo.svg" alt="" />
          <span className="brand-copy">
            <strong>LearnFlow</strong>
            <small>Learn with clarity</small>
          </span>
        </a>

        <div className="course-switcher">
          <label htmlFor="course">当前学习</label>
          <div id="course-picker" />
        </div>

        <LearningNavigation />

        <div className="sidebar-footer">
          <span className="local-indicator" aria-hidden="true" />
          <span>学习记录保存在本机</span>
          <small id="connection">正在连接</small>
        </div>
      </aside>

      <main className="learning-main">
        <header className="mobile-header">
          <a className="learning-brand" href="#home">
            <img className="learning-brand-logo" src="/learnflow-logo.svg" alt="" />
            <strong>LearnFlow</strong>
          </a>
          <Button as="a" href="#settings" variant="tertiary" size="sm">
            <Settings className="mobile-settings-icon" aria-hidden="true" />
            课程设置
          </Button>
        </header>

        <div className="main-inner">
          <div id="notice" role="status" aria-live="polite" />
          <PageLoading id="workspace-loading">正在打开学习空间</PageLoading>
          <PageLoading id="route-loading" hidden>正在打开页面</PageLoading>
          <div id="content" aria-live="polite" />
        </div>
      </main>

      <Button
        id="qa-launcher"
        variant="primary"
        hidden
        aria-controls="teacher-panel"
        aria-expanded="false"
      >
        <ChatBubbleOutline aria-hidden="true" />
        问老师
      </Button>
      <div id="teacher-host" />

      <TrainingDialog />
    </div>
  );
}

const root = createRoot(document.getElementById("root"));
flushSync(() => {
  root.render(
    <LearningConfigProvider>
      <AntApp>
        <AppShell />
      </AntApp>
    </LearningConfigProvider>,
  );
});

await import("./training/controller.jsx");
