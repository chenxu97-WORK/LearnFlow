import { PromptEditor } from "./prompt-editor.jsx";
import { PageLoading } from "../components/page-loading.jsx";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Drawer,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Tag,
  Tabs,
  Typography,
  Modal,
} from "antd";
import { LearningConfigProvider } from "../components/antd.jsx";

const { Paragraph, Text, Title } = Typography;
const sourceNames = {
  modelscope: "ModelScope",
  bos: "百度 BOS",
  aistudio: "AI Studio",
  huggingface: "Hugging Face",
};

function ModelManagement({ api }) {
  const [models, setModels] = useState(null);
  const [workflows, setWorkflows] = useState(null);
  const [prompts, setPrompts] = useState(null);
  const [editingPrompt, setEditingPrompt] = useState(null);
  const [promptDraft, setPromptDraft] = useState("");
  const [promptPreview, setPromptPreview] = useState(null);
  const [promptSaving, setPromptSaving] = useState(false);
  const [promptTesting, setPromptTesting] = useState(false);
  const [promptError, setPromptError] = useState("");
  const [activeTab, setActiveTab] = useState("workflows");
  const [ocr, setOcr] = useState(null);
  const [checks, setChecks] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [modelForm] = Form.useForm();

  const refresh = async () => {
    const [modelStatus, workflowStatus, promptStatus, ocrStatus] = await Promise.all([
      api("platform/models/configuration"),
      api("platform/models/workflows"),
      api("platform/models/prompts"),
      api("platform/ocr"),
    ]);
    setModels(modelStatus);
    setWorkflows(workflowStatus);
    setPrompts(promptStatus);
    setOcr(ocrStatus);
    modelForm.setFieldsValue({
      applicationId: "",
      timeoutMs: modelStatus.timeoutMs,
      models: modelStatus.models.map(({ endpoint, model }) => ({
        endpoint,
        model,
      })),
      clearApplicationId: false,
    });
  };

  useEffect(() => {
    refresh().catch((error) =>
      setNotice({ type: "error", text: error.message }),
    );
  }, []);

  const saveModels = async (values) => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await api("platform/models/configuration", {
        applicationId: values.applicationId,
        clearApplicationId: values.clearApplicationId === true,
        timeoutMs: values.timeoutMs,
        models: models.models.map((model, index) => ({
          id: model.id,
          endpoint: values.models[index].endpoint,
          model: values.models[index].model,
        })),
      });
      setModels(result);
      setPrompts(await api("platform/models/prompts"));
      modelForm.setFieldValue("applicationId", "");
      modelForm.setFieldValue("clearApplicationId", false);
      setNotice({ type: "success", text: "模型接入配置已保存到本机。" });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  };

  const saveWorkflows = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const values = Object.fromEntries(
        workflows.map(({ id, model }) => [id, model]),
      );
      const result = await api("platform/models/workflows", values);
      setWorkflows(result);
      setPrompts(await api("platform/models/prompts"));
      setNotice({
        type: "success",
        text: "业务流程的默认模型已更新。之后新发起的请求会使用新选择。",
      });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  };

  const openPrompt = (prompt) => {
    setEditingPrompt(prompt);
    setPromptDraft(prompt.prompt);
    setPromptPreview(null);
    setPromptError("");
  };
  const closePrompt = () => {
    if (editingPrompt && promptDraft !== editingPrompt.prompt) {
      Modal.confirm({
        title: "放弃未保存的修改？",
        content: "提示词修改尚未保存。",
        okText: "放弃修改",
        cancelText: "继续编辑",
        onOk: () => setEditingPrompt(null),
      });
      return;
    }
    setEditingPrompt(null);
  };
  const savePrompt = async () => {
    if (!editingPrompt) return;
    setPromptSaving(true);
    setPromptError("");
    try {
      const saved = await api("platform/models/prompts", {
        id: editingPrompt.id,
        prompt: promptDraft,
      });
      setPrompts((current) =>
        current.map((item) => (item.id === saved.id ? saved : item)),
      );
      setEditingPrompt(saved);
      setPromptDraft(saved.prompt);
      setPromptPreview(null);
      setNotice({ type: "success", text: `${saved.label}提示词已保存。` });
    } catch (error) {
      setPromptError(error.message);
    } finally {
      setPromptSaving(false);
    }
  };
  const restorePrompt = async () => {
    if (!editingPrompt) return;
    setPromptSaving(true);
    setPromptError("");
    try {
      const saved = await api("platform/models/prompts", {
        id: editingPrompt.id,
        reset: true,
      });
      setPrompts((current) =>
        current.map((item) => (item.id === saved.id ? saved : item)),
      );
      setEditingPrompt(saved);
      setPromptDraft(saved.prompt);
      setPromptPreview(null);
      setNotice({ type: "success", text: `${saved.label}提示词已恢复为默认设置。` });
    } catch (error) {
      setPromptError(error.message);
    } finally {
      setPromptSaving(false);
    }
  };
  const testPrompt = async () => {
    if (!editingPrompt) return;
    setPromptTesting(true);
    setPromptError("");
    setPromptPreview(null);
    try {
      setPromptPreview(
        await api("platform/models/prompts/test", {
          id: editingPrompt.id,
          prompt: promptDraft,
        }),
      );
    } catch (error) {
      setPromptError(error.message);
    } finally {
      setPromptTesting(false);
    }
  };

  const saveOcr = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const result = await api("platform/ocr", {
        version: ocr.version,
        source: ocr.source,
      });
      setOcr(result);
      setNotice({
        type: "success",
        text: "OCR 配置已保存，将用于之后开始的资料读取任务。",
      });
    } catch (error) {
      setNotice({ type: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  };

  const testModel = async (id) => {
    setChecks((current) => ({ ...current, [id]: { loading: true } }));
    try {
      const result = await api(`platform/models/${id}/check`, {});
      setChecks((current) => ({
        ...current,
        [id]: {
          success: true,
          text: `连接成功 · ${result.model || "接口已响应"}`,
        },
      }));
    } catch (error) {
      setChecks((current) => ({
        ...current,
        [id]: { success: false, text: error.message },
      }));
    }
  };

  if (!models || !workflows || !prompts || !ocr)
    return notice ? (
      <Alert type="error" title={notice.text} showIcon />
    ) : (
      <PageLoading aria-label="正在读取模型管理配置">正在读取模型管理配置</PageLoading>
    );

  const configuredCount = models.models.filter(
    (model) => model.configured,
  ).length;
  const cachedModels = ocr.models
    .map(
      (model) =>
        `${model.name} ${model.cached ? `已缓存 ${Math.ceil(model.bytes / 1024 / 1024)} MB` : "待下载"}`,
    )
    .join("、");
  const editingWorkflow =
    editingPrompt &&
    workflows.find((workflow) => workflow.id === editingPrompt.workflowId);

  return (
    <LearningConfigProvider>
      <div className="model-management-page">
        <header className="model-page-heading">
          <div>
            <Title level={1}>模型管理</Title>
            <Paragraph>按业务流程设置使用的模型和提示词。</Paragraph>
          </div>
          <Tag
            color={
              configuredCount === models.models.length ? "success" : "warning"
            }
          >
            {configuredCount}/{models.models.length} 个模型已配置
          </Tag>
        </header>

        {notice && (
          <Alert
            type={notice.type}
            message={notice.text}
            showIcon
            closable
            onClose={() => setNotice(null)}
          />
        )}

        <Tabs
          activeKey={activeTab}
          onChange={setActiveTab}
          aria-label="管理项目"
          animated={{ inkBar: true, tabPane: false }}
          items={[
            {
              key: "workflows",
              label: "业务流程",
              children: (
                <Card className="model-management-card">
                  <Paragraph type="secondary">
                    按任务选择模型。上传资料识别的设置从下一批上传开始生效。
                  </Paragraph>
                  <Form layout="vertical" onFinish={saveWorkflows}>
                    <Row gutter={[16, 8]}>
                      {workflows.map((workflow) => {
                        const prompt = prompts.find((item) => item.workflowId === workflow.id);
                        return (
                        <Col span={8} key={workflow.id}>
                          <Form.Item label={workflow.label}>
                            <Select
                              value={workflow.model}
                              onChange={(modelId) =>
                                setWorkflows((current) =>
                                  current.map((item) =>
                                    item.id === workflow.id
                                      ? {
                                          ...item,
                                          model: modelId,
                                          configured:
                                            item.availableModels.find(
                                              (model) => model.id === modelId,
                                            )?.configured === true,
                                        }
                                      : item,
                                  ),
                                )
                              }
                              options={workflow.availableModels.map(
                                (model) => ({
                                  value: model.id,
                                  label: `${model.name}${model.configured ? " · 已配置" : " · 未配置"}`,
                                }),
                              )}
                            />
                          </Form.Item>
                          <Space size={8} wrap>
                          {prompt && (
                            <>
                              <Tag color={prompt.customized ? "blue" : "default"}>
                                {prompt.customized ? "提示词已自定义" : "使用默认提示词"}
                              </Tag>
                              <Button type="link" onClick={() => openPrompt(prompt)}>配置提示词</Button>
                            </>
                          )}
                          </Space>
                          {!workflow.configured && (
                            <Text type="warning">
                              所选模型尚未配置凭据，流程发起时会提示先完成接入。
                            </Text>
                          )}
                        </Col>
                        );
                      })}
                    </Row>
                    <Button type="primary" htmlType="submit" loading={saving}>
                      保存流程选择
                    </Button>
                  </Form>
                </Card>
              ),
            },

            {
              key: "access",
              label: "模型接入",
              children: (
                <Card className="model-management-card">
                  <Paragraph type="secondary">
                    每个模型分别设置 HTTPS 接口地址和模型标识。应用 ID
                    由当前服务配置中的模型共用，仅保存在本机，不会在页面或状态接口中回显。
                  </Paragraph>
                  <Form
                    form={modelForm}
                    layout="vertical"
                    onFinish={saveModels}
                  >
                    <Row gutter={[16, 8]}>
                      {models.models.map((model, index) => (
                        <Col span={12} key={model.id}>
                          <Card
                            size="small"
                            title={model.name}
                            extra={
                              model.configured ? (
                                <Tag color="success">已配置凭据</Tag>
                              ) : (
                                <Tag>待配置</Tag>
                              )
                            }
                          >
                            <Form.Item
                              label={`接口地址${model.endpointManagedByEnvironment ? " · 环境变量管理" : ""}`}
                              name={["models", index, "endpoint"]}
                              rules={[
                                {
                                  required: true,
                                  message: "请填写 HTTPS 接口地址",
                                },
                              ]}
                            >
                              <Input
                                type="url"
                                readOnly={model.endpointManagedByEnvironment}
                              />
                            </Form.Item>
                            <Form.Item
                              label={`模型标识${model.modelManagedByEnvironment ? " · 环境变量管理" : ""}`}
                              name={["models", index, "model"]}
                            >
                              <Input
                                readOnly={model.modelManagedByEnvironment}
                              />
                            </Form.Item>
                            <Space size={12} wrap>
                              <Button
                                onClick={() => testModel(model.id)}
                                loading={checks[model.id]?.loading}
                              >
                                检测连接
                              </Button>
                              {checks[model.id] &&
                                !checks[model.id].loading && (
                                  <Text
                                    type={
                                      checks[model.id].success
                                        ? "success"
                                        : "danger"
                                    }
                                  >
                                    {checks[model.id].text}
                                  </Text>
                                )}
                            </Space>
                          </Card>
                        </Col>
                      ))}
                    </Row>
                    <Divider />
                    <Row gutter={[16, 8]}>
                      <Col span={12}>
                        <Form.Item
                          label={`共享应用 ID${models.credentialManagedByEnvironment ? " · 环境变量管理" : ""}`}
                          name="applicationId"
                          extra={
                            models.credentialManagedByEnvironment
                              ? "由环境变量提供"
                              : models.credentialSource === "file"
                                ? "已保存在本机，留空表示保持不变"
                                : "填入已获授权的应用 ID"
                          }
                        >
                          <Input.Password
                            autoComplete="new-password"
                            readOnly={models.credentialManagedByEnvironment}
                          />
                        </Form.Item>
                        {models.credentialSource === "file" &&
                          !models.credentialManagedByEnvironment && (
                            <Form.Item
                              name="clearApplicationId"
                              valuePropName="checked"
                            >
                              <Checkbox>清除本机保存的应用 ID</Checkbox>
                            </Form.Item>
                          )}
                      </Col>
                      <Col span={12}>
                        <Form.Item
                          label={`模型等待时间（毫秒）${models.timeoutManagedByEnvironment ? " · 环境变量管理" : ""}`}
                          name="timeoutMs"
                          rules={[{ required: true }]}
                        >
                          <InputNumber
                            min={1000}
                            max={900000}
                            step={1000}
                            style={{ width: "100%" }}
                            readOnly={models.timeoutManagedByEnvironment}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                    <Button type="primary" htmlType="submit" loading={saving}>
                      保存接入配置
                    </Button>
                  </Form>
                </Card>
              ),
            },

            {
              key: "ocr",
              label: "资料识别 OCR",
              children: (
                <Card className="model-management-card">
                  <Paragraph type="secondary">
                    {ocr.version === "PP-OCRv6_medium"
                      ? "PP-OCRv6 medium"
                      : "PP-OCRv4 mobile"}{" "}
                    · Python 环境{ocr.installed ? "已安装" : "未安装"} ·{" "}
                    {sourceNames[ocr.source] || ocr.source}
                    {ocr.sourceManagedByEnvironment ? "（环境变量管理）" : ""}
                  </Paragraph>
                  <Paragraph type="secondary">{cachedModels}</Paragraph>
                  {!ocr.installed && (
                    <Alert
                      type="warning"
                      showIcon
                      message="首次安装请运行 scripts/setup-paddle-ocr.ps1。页面不会自动下载 Python 环境或大型模型。"
                    />
                  )}
                  <Form layout="vertical" onFinish={saveOcr}>
                    <Row gutter={16}>
                      <Col span={12}>
                        <Form.Item label="识别模型">
                          <Select
                            value={ocr.version}
                            onChange={(version) =>
                              setOcr((current) => ({ ...current, version }))
                            }
                            options={[
                              {
                                value: "PP-OCRv6_medium",
                                label: "PP-OCRv6 medium（默认）",
                              },
                              {
                                value: "PP-OCRv4_mobile",
                                label: "PP-OCRv4 mobile",
                              },
                            ]}
                          />
                        </Form.Item>
                      </Col>
                      <Col span={12}>
                        <Form.Item
                          label={`模型下载来源${ocr.sourceManagedByEnvironment ? " · 环境变量管理" : ""}`}
                        >
                          <Select
                            value={ocr.source}
                            onChange={(source) =>
                              setOcr((current) => ({ ...current, source }))
                            }
                            disabled={ocr.sourceManagedByEnvironment}
                            options={Object.entries(sourceNames).map(
                              ([value, label]) => ({ value, label }),
                            )}
                          />
                        </Form.Item>
                      </Col>
                    </Row>
                    <Button htmlType="submit" loading={saving}>
                      保存 OCR 配置
                    </Button>
                  </Form>
                </Card>
              ),
            },
          ]}
        />
        <Drawer
          title={editingPrompt?.label}
          width={560}
          open={Boolean(editingPrompt)}
          onClose={closePrompt}
          destroyOnHidden
          footer={
            <div className="model-prompt-footer">
              <Text type="secondary">
                {promptDraft !== editingPrompt?.prompt ? "有未保存的修改" : ""}
              </Text>
              <Space>
                <Button onClick={closePrompt}>取消</Button>
                <Button
                  type="primary"
                  onClick={savePrompt}
                  loading={promptSaving}
                  disabled={!editingPrompt || !promptDraft.trim() || promptDraft === editingPrompt.prompt}
                >
                  保存并生效
                </Button>
              </Space>
            </div>
          }
        >
          {editingPrompt && (
            <>
              <Form layout="vertical">
                <Form.Item label="当前模型">
                  <Select
                    value={editingPrompt.model}
                    disabled
                    options={editingWorkflow?.availableModels.map((model) => ({
                      value: model.id,
                      label: `${model.name}${model.configured ? " · 已配置" : " · 未配置"}`,
                    }))}
                  />
                </Form.Item>
                <PromptEditor key={editingPrompt.id + ":" + editingPrompt.prompt}
                  api={api} prompt={editingPrompt} value={promptDraft} saving={promptSaving}
                  onChange={text => { setPromptDraft(text); setPromptPreview(null); }}
                  onRestore={restorePrompt} />
                <Paragraph type="secondary">
                  {editingPrompt.id === "visual-import"
                    ? "保存后用于下一批上传资料的模型识别。本地读取与 OCR 不使用提示词。"
                    : editingPrompt.id === "document-qa"
                    ? "保存后用于下一次提问的回答和依据核对。"
                    : "保存后用于下一次模型调用。试跑使用合成示例。"}
                </Paragraph>
                {promptError && <Alert type="error" showIcon message={promptError} className="model-prompt-error" />}
                {editingPrompt.supportsTrial && <Card size="small" title="示例试跑" className="model-prompt-preview">
                  {!editingPrompt.configured && (
                    <Alert
                      type="warning"
                      showIcon
                      message="当前模型尚未配置接口或应用 ID。"
                      action={
                        <Button
                          type="link"
                          onClick={() => {
                            setEditingPrompt(null);
                            setActiveTab("access");
                          }}
                        >
                          去模型接入
                        </Button>
                      }
                    />
                  )}
                  <Button onClick={testPrompt} loading={promptTesting} disabled={!promptDraft.trim() || !editingPrompt.configured}>
                    使用当前模型试跑
                  </Button>
                  {promptPreview && (
                    <div className="model-prompt-result" aria-live="polite">
                      <Text type="secondary">模型：{promptPreview.model}</Text>
                      <pre>{JSON.stringify(promptPreview.result, null, 2)}</pre>
                    </div>
                  )}
                </Card>}
              </Form>
            </>
          )}
        </Drawer>
      </div>
    </LearningConfigProvider>
  );
}

export function ModelManagementView({ api }) {
  return <ModelManagement api={api} />;
}
