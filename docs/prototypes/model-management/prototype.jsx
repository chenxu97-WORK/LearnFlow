import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Alert, App, Button, Card, Drawer, Form, Input, InputNumber, Select, Space, Table, Tabs, Tag, Typography } from "antd";
import { ApiOutlined, BarChartOutlined, BookFilled, FolderOpenOutlined, HomeOutlined, QuestionCircleOutlined, ReloadOutlined, SettingOutlined } from "@ant-design/icons";
import { LearningConfigProvider } from "../../../frontend/src/components/antd.jsx";
import "./prototype.css";

const { Title, Paragraph, Text } = Typography;
const qwen = "Qwen4-Max";
const flash = "DeepSeek v4.1 Flash";
const prompts = {
  report: "像老师给学员做一次课后反馈。用“你”和日常短句，先说这次看到了什么，再说哪个地方值得多练。区分答错和答对但拿不准。记录少就直说。最后给一个下次做题就能试的办法。",
  explanation: "像老师在答疑。先说这道题该从哪里入手，再讲每个选项为什么对或错，最后提醒一个容易弄混的地方。",
  materials: "按讲义里的顺序梳理重点。遇到术语，先用一句容易听懂的话解释，再引用资料里的原文。",
  tutor: "先直接回答学员的问题，再用简短的步骤解释为什么。涉及术语时，给一个简短的例子。",
};
const workflows = [
  { id: "report", name: "AI 学习报告", detail: "根据作答记录给反馈和练习建议", model: qwen },
  { id: "explanation", name: "练习答后讲解", detail: "讲清选项和判断依据", model: qwen },
  { id: "materials", name: "资料学习重点", detail: "整理指定页码的学习重点", model: flash },
  { id: "tutor", name: "问老师", detail: "回答学习问题并提供依据", model: qwen },
  { id: "recognition", name: "上传资料识别", detail: "提取资料文字、试题和题位", model: qwen },
];
const examples = {
  report: ["有效作答 8 次，答对 6 次。供给与需求做了 4 次，答对 3 次，其中 1 次答对但不确定。", "供给与需求这几道，你答对了大半，有一次选对了但还拿不准。下次找两道同类题，先说清是价格变了，还是别的条件变了，再去选答案。"],
  explanation: ["答后讲解示例 · 区分需求量变化和需求变化。", "先找题目里变的是哪个条件。商品自己的价格变动时，沿着原来的需求曲线找新位置。收入等条件变动时，需求曲线才会移动。"],
  materials: ["资料示例 · 第 3 页讲解需求曲线。", "先记住需求曲线在说什么。其他条件相同时，它把不同价格下愿意买的数量连起来。"],
  tutor: ["学员提问 · 降价以后买得多，算需求变化吗？", "先看是哪一种条件变了。如果只有商品自己的价格降了，买得更多属于需求量变化。"],
};
const savedKey = "learnflow-model-management-prototype";
const connectionKey = savedKey + "-connections";
const connectionDefaults = {
  [qwen]: { endpoint: "", model: "qwen4-max", configured: false },
  [flash]: { endpoint: "", model: "deepseek-v4.1-flash", configured: false },
};
const ocrDefaults = {
  version: "PP-OCRv6_medium",
  source: "modelscope",
  installed: false,
  models: [
    { name: "PP-OCRv6 medium", cached: true, bytes: 182 * 1024 * 1024 },
    { name: "PP-OCRv4 mobile", cached: false, bytes: 0 },
  ],
};
const sourceNames = {
  modelscope: "ModelScope",
  bos: "百度 BOS",
  aistudio: "AI Studio",
  huggingface: "Hugging Face",
};

function ModelPrototype() {
  const { message, modal } = App.useApp();
  const [settings, setSettings] = useState(() => JSON.parse(localStorage.getItem(savedKey) || "{}"));
  const [connections, setConnections] = useState(() => ({
    ...connectionDefaults,
    ...JSON.parse(localStorage.getItem(connectionKey) || "{}"),
  }));
  const [activeTab, setActiveTab] = useState("flows");
  const [credential, setCredential] = useState(() => localStorage.getItem(connectionKey + "-credential") || "");
  const [credentialDraft, setCredentialDraft] = useState(credential);
  const [connectionNotice, setConnectionNotice] = useState("");
  const [ocr, setOcr] = useState(() => ({
    ...ocrDefaults,
    ...JSON.parse(localStorage.getItem(savedKey + "-ocr") || "{}"),
  }));
  const [ocrNotice, setOcrNotice] = useState("");
  const [current, setCurrent] = useState(null);
  const [draft, setDraft] = useState(null);
  const [preview, setPreview] = useState(null);
  const saved = current && (settings[current.id] ?? { model: current.model, prompt: prompts[current.id] });
  const dirty = saved && (draft.model !== saved.model || draft.prompt !== saved.prompt);
  const hasPrompt = Boolean(current && prompts[current.id]);
  const valid = !hasPrompt || Boolean(draft?.prompt.trim());

  function edit(row) {
    setCurrent(row);
    setDraft(settings[row.id] ?? { model: row.model, prompt: prompts[row.id] });
    setPreview(null);
  }

  function update(change) {
    setDraft({ ...draft, ...change });
    setPreview(null);
  }

  function close() {
    if (!dirty) return setCurrent(null);
    modal.confirm({
      title: "放弃未保存的修改？",
      okText: "放弃修改",
      cancelText: "继续编辑",
      onOk: () => setCurrent(null),
    });
  }

  function save() {
    const next = { ...settings, [current.id]: { ...draft, prompt: draft.prompt?.trim() } };
    localStorage.setItem(savedKey, JSON.stringify(next));
    setSettings(next);
    setCurrent(null);
    message.success("已保存到本机原型");
  }

  function saveConnections() {
    localStorage.setItem(connectionKey, JSON.stringify(connections));
    localStorage.setItem(connectionKey + "-credential", credentialDraft);
    setCredential(credentialDraft);
    setConnectionNotice("模型地址、标识和凭据已保存到本机原型。");
    message.success("接入配置已保存到本机原型");
  }

  function updateConnection(name, field, value) {
    setConnections((previous) => ({
      ...previous,
      [name]: { ...previous[name], [field]: value, configured: false },
    }));
  }

  function saveOcr() {
    localStorage.setItem(savedKey + "-ocr", JSON.stringify(ocr));
    setOcrNotice("OCR 设置已保存到本机原型。");
    message.success("OCR 设置已保存到本机原型");
  }

  function testConnection(name) {
    if (!connections[name]?.endpoint.trim() || !credential.trim()) {
      message.warning("请先填写接口地址和应用 ID / API 凭据。");
      return;
    }
    setConnections((previous) => ({
      ...previous,
      [name]: { ...previous[name], configured: true },
    }));
    message.success(name+"：原型模拟检测通过");
  }

  const columns = [
    { title: "业务流程", dataIndex: "name", width: "41%", render: (name, row) => <><strong>{name}</strong><div className="flow-detail">{row.detail}</div></> },
    { title: "当前模型", render: (_, row) => {
      const name = settings[row.id]?.model ?? row.model;
      return <Space>{name}<Tag color={connections[name]?.configured && credential ? "success" : "warning"}>{connections[name]?.configured && credential ? "已接入" : "待接入"}</Tag></Space>;
    } },
    { title: "提示词", render: (_, row) => {
      if (!prompts[row.id]) return <Text type="secondary">系统管理</Text>;
      const custom = settings[row.id]?.prompt && settings[row.id].prompt !== prompts[row.id];
      return <Tag color={custom ? "blue" : undefined}>{custom ? "已自定义" : "默认"}</Tag>;
    } },
    { title: "操作", width: 126, align: "right", render: (_, row) => (
      <Button type="link" aria-label={`配置${row.name}`} onClick={() => edit(row)}>配置</Button>
    ) },
  ];

  return (
    <div className="layout">
      <aside className="workspace">
        <div className="brand"><BookFilled /><span>LearnFlow</span></div>
        <div className="course"><Text type="secondary">当前学习</Text><div>中级经济师《经济基础知识》</div></div>
        <nav aria-label="学习平台">
          {[
            [HomeOutlined, "今天学什么"], [FolderOpenOutlined, "我的资料"],
            [QuestionCircleOutlined, "测试题库"], [ReloadOutlined, "错题与复习"],
            [BarChartOutlined, "学习情况"], [ApiOutlined, "模型管理"], [SettingOutlined, "培训主题与备份"],
          ].map(([Icon, label]) => <div className={label === "模型管理" ? "selected" : ""} key={label}><Icon />{label}</div>)}
        </nav>
      </aside>
      <main>
        <header className="page-heading">
          <Title level={1}>模型管理</Title>
          <Paragraph type="secondary">按业务流程设置使用的模型和提示词。</Paragraph>
        </header>
        <Tabs activeKey={activeTab} onChange={setActiveTab} items={[
          { key: "flows", label: "业务流程", children: <Card className="flows"><Table rowKey="id" pagination={false} columns={columns} dataSource={workflows} /></Card> },
          { key: "access", label: "模型接入", children: <Card title="模型连接配置">
            <Paragraph type="secondary">每个模型分别设置接口 URL 和模型标识。应用 ID（API 凭据）按当前服务配置由模型共用，在本机保存，不会回显。</Paragraph>
            {connectionNotice && <Alert type="success" showIcon title={connectionNotice} style={{ marginBottom: 20 }} />}
            {[qwen, flash].map((name) => <Card className="connection-card" size="small" title={<Space>{name}<Tag color={connections[name]?.configured && credential ? "success" : "warning"}>{connections[name]?.configured && credential ? "已接入" : "待接入"}</Tag></Space>} key={name}>
              <Form layout="vertical">
                <div className="connection-fields">
                  <Form.Item label="接口地址（URL）"><Input type="url" aria-label={name+" 接口地址"} placeholder="https://服务地址/v1" value={connections[name]?.endpoint} onChange={(event) => updateConnection(name,"endpoint",event.target.value)} /></Form.Item>
                  <Form.Item label="模型标识"><Input aria-label={name+" 模型标识"} value={connections[name]?.model} onChange={(event) => updateConnection(name,"model",event.target.value)} /></Form.Item>
                </div>
                <Button onClick={() => testConnection(name)}>检测连接</Button>
              </Form>
            </Card>)}
            <div className="connection-fields credential-fields">
              <Form.Item label="应用 ID / API 凭据" extra={credential ? "已保存在本机，输入新值可替换" : "填入服务提供方签发的凭据"}>
                <Input.Password autoComplete="new-password" aria-label="应用 ID / API 凭据" value={credentialDraft} onChange={(event) => setCredentialDraft(event.target.value)} placeholder={credential ? "留空以保持当前凭据" : "输入 API 凭据"} />
              </Form.Item>
              <Form.Item label="模型等待时间（毫秒）"><InputNumber min={1000} max={900000} defaultValue={60000} style={{ width:"100%" }} /></Form.Item>
            </div>
            <Button type="primary" onClick={saveConnections}>保存接入配置</Button>
          </Card> },
          { key: "ocr", label: "资料识别 OCR", children: <Card title="本地 OCR 配置">
            <Alert type="info" showIcon title="OCR 在本机运行" description="不调用上面的模型 API，也不需要模型 URL 或 API 凭据。识别模型文件会下载到本机缓存。" style={{ marginBottom: 20 }} />
            {ocrNotice && <Alert type="success" showIcon title={ocrNotice} style={{ marginBottom: 20 }} />}
            <Space wrap style={{ marginBottom: 16 }}>
              <Tag color={ocr.installed ? "success" : "warning"}>Python 环境{ocr.installed ? "已安装" : "未安装"}</Tag>
              <Text type="secondary">当前下载源：{sourceNames[ocr.source]}</Text>
            </Space>
            {!ocr.installed && <Alert type="warning" showIcon title="首次使用前需安装本地识别环境" description="运行项目中的 scripts/setup-paddle-ocr.ps1。此页面不会自动下载 Python 环境或大型模型。" style={{ marginBottom: 20 }} />}
            <div className="ocr-model-list">
              {ocr.models.map((model) => <div className="ocr-model-row" key={model.name}>
                <Text strong>{model.name}</Text>
                <Text type="secondary">{model.cached ? `已缓存 ${Math.ceil(model.bytes / 1024 / 1024)} MB` : "未下载"}</Text>
              </div>)}
            </div>
            <Form layout="vertical" onFinish={saveOcr}>
              <div className="connection-fields">
                <Form.Item label="识别模型">
                  <Select value={ocr.version} onChange={(version) => setOcr((state) => ({ ...state, version }))} options={[
                    { value: "PP-OCRv6_medium", label: "PP-OCRv6 medium（默认，准确率优先）" },
                    { value: "PP-OCRv4_mobile", label: "PP-OCRv4 mobile（体积较小）" },
                  ]} />
                </Form.Item>
                <Form.Item label="模型下载来源">
                  <Select value={ocr.source} onChange={(source) => setOcr((state) => ({ ...state, source }))} options={Object.entries(sourceNames).map(([value,label])=>({value,label}))} />
                </Form.Item>
              </div>
              <Button type="primary" onClick={saveOcr}>保存 OCR 配置</Button>
            </Form>
          </Card> },
        ]} />
      </main>
      <Drawer
        title={current?.name}
        size={570}
        open={Boolean(current)}
        onClose={close}
        footer={<div className="drawer-footer">
          <Text type="secondary" role="status">{dirty ? "有未保存的修改" : ""}</Text>
          <Space><Button onClick={close}>取消</Button><Button type="primary" disabled={!dirty || !valid} onClick={save}>保存并生效</Button></Space>
        </div>}
      >
        {current && <Form layout="vertical">
          <Form.Item label="使用模型" htmlFor="flow-model">
            <Select id="flow-model" value={draft.model} options={[qwen, flash, ...(hasPrompt ? [] : ["本地读取与 OCR"])].map((value) => ({ value, label: `${value}${connections[value]?.configured && credential ? " · 已接入" : value === "本地读取与 OCR" ? "" : " · 待接入"}` }))} onChange={(model) => update({ model })} />
          </Form.Item>
          {draft.model !== "本地读取与 OCR" && (!connections[draft.model]?.configured || !credential) && (
            <Alert
              type="warning"
              showIcon
              title="此模型还没有接入配置"
              description={<Button type="link" onClick={() => { setCurrent(null); setActiveTab("access"); }}>去配置接口 URL 和 API 凭据</Button>}
              style={{ marginBottom: 20 }}
            />
          )}
          {hasPrompt && <>
            <div className="prompt-title">
              <Title level={5}>提示词</Title>
              <Button type="link" onClick={() => update({ prompt: prompts[current.id] })} disabled={draft.prompt === prompts[current.id]}>恢复默认</Button>
            </div>
            <label className="sr-only" htmlFor="prompt-text">提示词</label>
            <Input.TextArea id="prompt-text" rows={6} maxLength={3000} showCount value={draft.prompt} onChange={(event) => update({ prompt: event.target.value })} />
            <p className="prompt-help">可调整语气、详略和讲解方式。保存后用于下一次生成。</p>
            <section className="example">
              <div className="example-heading">
                <Title level={5}>示例试跑</Title>
                <Button disabled={!valid} onClick={() => setPreview(examples[current.id][1])}>试跑示例</Button>
              </div>
              <Paragraph type="secondary">示例输入 · {examples[current.id][0]}</Paragraph>
              {preview && <Alert type="info" title="预设输出示例" description={preview} />}
            </section>
          </>}
        </Form>}
      </Drawer>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <LearningConfigProvider><App><ModelPrototype /></App></LearningConfigProvider>,
);
