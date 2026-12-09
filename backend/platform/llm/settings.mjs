import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { loadModelConfig } from "./config.mjs";
import { requireValue } from "../validation.mjs";
import { promptWorkflows, managedPrompts, trainingPrompts } from "../../modules/training/ai/prompts.mjs";

const fields = {
  "qwen4-max": {
    endpoint: "DEPT_LLM_QWEN_URL",
    model: "DEPT_LLM_QWEN_MODEL",
  },
  "deepseek-v4.1-flash": {
    endpoint: "DEPT_LLM_FLASH_URL",
    model: "DEPT_LLM_FLASH_MODEL",
  },
};

const credentialKey = "DEPT_LLM_APP_ID";
const timeoutKey = "DEPT_LLM_TIMEOUT_MS";
const invalidKey = (name) => new Error(`${name} 配置无效。`);
const workflowFile = "model-workflows.json";
const promptFile = "model-prompts.json";
const workflows = [
  {
    id: "material-summary",
    label: "资料学习重点",
    defaultModel: "deepseek-v4.1-flash",
  },
  {
    id: "answer-explanation",
    label: "练习答后讲解",
    defaultModel: "qwen4-max",
  },
  {
    id: "learning-report",
    label: "AI 学习报告",
    defaultModel: "qwen4-max",
  },
  { id: "document-qa", label: "问老师回答与依据核对", defaultModel: "qwen4-max" },
  {
    id: "visual-import",
    label: "上传资料识别",
    defaultModel: "qwen4-max",
    models: ["qwen4-max", "local"],
  },
];
const workflowAccepts = ({ models }, model) =>
  models ? models.includes(model) : fieldsModelId(model);

export class ModelSettings {
  constructor({ root, env = process.env, gateway }) {
    this.root = root;
    this.env = env;
    this.gateway = gateway;
  }

  localValues() {
    const file = path.join(this.root, ".local", "models.env");
    return fs.existsSync(file) ? parseEnv(fs.readFileSync(file, "utf8")) : {};
  }

  workflowValues() {
    const defaults = Object.fromEntries(
      workflows.map(({ id, defaultModel }) => [id, defaultModel]),
    );
    try {
      const saved = JSON.parse(
        fs.readFileSync(path.join(this.root, ".local", workflowFile), "utf8"),
      );
      return Object.fromEntries(
        workflows.map((workflow) => [
          workflow.id,
          workflowAccepts(workflow, saved[workflow.id])
            ? saved[workflow.id]
            : defaults[workflow.id],
        ]),
      );
    } catch {
      return defaults;
    }
  }

  workflow(id) {
    return this.workflowValues()[id];
  }

  promptWorkflow(id) {
    return promptWorkflows[id];
  }

  promptValues() {
    try {
      const saved = JSON.parse(
        fs.readFileSync(path.join(this.root, ".local", promptFile), "utf8"),
      );
      return Object.fromEntries(
        Object.keys(managedPrompts).flatMap((id) =>
          typeof saved[id] === "string" &&
          saved[id].trim() &&
          saved[id].length <= 12000
            ? [[id, saved[id]]]
            : [],
        ),
      );
    } catch {
      return {};
    }
  }

  prompt(id) {
    return this.promptValues()[id] ?? managedPrompts[id];
  }

  promptStatus() {
    const saved = this.promptValues();
    const workflowStatus = new Map(
      this.workflowStatus().map((workflow) => [workflow.id, workflow]),
    );
    return Object.entries(managedPrompts).map(([id, defaultPrompt]) => {
      const workflow = workflowStatus.get(promptWorkflows[id]);
      return {
        id,
        workflowId: workflow.id,
        label: workflow.label,
        supportsTrial: Object.hasOwn(trainingPrompts, id),
        prompt: saved[id] ?? defaultPrompt,
        defaultPrompt,
        customized: Boolean(saved[id]),
        model: workflow?.model,
        configured: workflow?.configured === true,
      };
    });
  }

  savePrompt(input) {
    requireValue(
      input && Object.hasOwn(managedPrompts, input.id),
      "请选择支持提示词管理的业务流程。",
    );
    const prompts = this.promptValues();
    if (input.reset === true) delete prompts[input.id];
    else {
      requireValue(
        typeof input.prompt === "string" &&
          input.prompt.trim().length > 0 &&
          input.prompt.length <= 12000 &&
          !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(input.prompt),
        "提示词不能为空，且最多 12000 个字符。",
      );
      if (input.prompt === managedPrompts[input.id]) delete prompts[input.id];
      else prompts[input.id] = input.prompt.trim();
    }
    const file = path.join(this.root, ".local", promptFile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(prompts, null, 2) + "\n", {
        encoding: "utf8",
        mode: 0o600,
      });
      fs.renameSync(temporary, file);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    return this.promptStatus().find((prompt) => prompt.id === input.id);
  }

  workflowStatus() {
    const models = this.gateway.status().models;
    const selected = this.workflowValues();
    return workflows.map(({ id, label, models: supported }) => {
      const availableModels = supported
        ? models.filter((model) => supported.includes(model.id)).concat({
            id: "local",
            name: "本地读取与 OCR",
            configured: true,
          })
        : models;
      const model = availableModels.find((entry) => entry.id === selected[id]);
      return {
        id,
        label,
        model: selected[id],
        configured: model?.configured === true,
        availableModels: availableModels.map(({ id, name, configured }) => ({
          id,
          name,
          configured,
        })),
      };
    });
  }

  saveWorkflows(input) {
    requireValue(input && typeof input === "object", "流程模型设置格式无效。");
    const existing = this.workflowValues();
    const selected = {
      ...input,
      "visual-import": Object.hasOwn(input, "visual-import")
        ? input["visual-import"]
        : existing["visual-import"],
      "learning-report": Object.hasOwn(input, "learning-report")
        ? input["learning-report"]
        : existing["learning-report"],
    };
    requireValue(
      workflows.every((workflow) => workflowAccepts(workflow, selected[workflow.id])),
      "请为每个业务流程选择一个已支持的模型。",
    );
    const file = path.join(this.root, ".local", workflowFile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      const values = Object.fromEntries(workflows.map(({ id }) => [id, selected[id]]));
      fs.writeFileSync(temporary, JSON.stringify(values, null, 2) + "\n", {
        encoding: "utf8",
        mode: 0o600,
      });
      fs.renameSync(temporary, file);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    return this.workflowStatus();
  }

  status() {
    const values = this.localValues();
    const settings = this.gateway.status();
    const hasEnvironmentValue = (key) =>
      Object.hasOwn(this.env, key) && String(this.env[key] || "").trim();
    return {
      ...settings,
      timeoutMs: settings.models[0]?.timeoutMs || 60000,
      credentialSource: hasEnvironmentValue(credentialKey)
        ? "environment"
        : values[credentialKey]
          ? "file"
          : "missing",
      credentialManagedByEnvironment: Boolean(
        hasEnvironmentValue(credentialKey),
      ),
      timeoutManagedByEnvironment: Boolean(hasEnvironmentValue(timeoutKey)),
      models: settings.models.map((model) => {
        const keys = fields[model.id];
        return {
          ...model,
          endpointManagedByEnvironment: Boolean(
            hasEnvironmentValue(keys.endpoint),
          ),
          modelManagedByEnvironment: Boolean(hasEnvironmentValue(keys.model)),
        };
      }),
    };
  }

  save(input) {
    requireValue(input && typeof input === "object", "模型设置格式无效。");
    requireValue(
      Array.isArray(input.models) && input.models.length === 2,
      "请检查两个模型的设置。",
    );
    requireValue(
      Number.isInteger(Number(input.timeoutMs)) &&
        Number(input.timeoutMs) >= 1000 &&
        Number(input.timeoutMs) <= 900000,
      "模型等待时间需设置在 1000 到 900000 毫秒之间。",
    );
    const byId = new Map(input.models.map((model) => [model.id, model]));
    requireValue(
      Object.keys(fields).every((id) => byId.has(id)),
      "模型列表不完整。",
    );

    const next = { ...this.localValues() };
    const envValue = (key) => String(this.env[key] || "").trim();
    const credential = String(input.applicationId || "").trim();
    requireValue(
      !/[\r\n]/.test(credential) && credential.length <= 500,
      "应用 ID 格式无效。",
    );
    if (input.clearApplicationId) {
      requireValue(
        !envValue(credentialKey),
        "应用 ID 由环境变量管理，请在那里修改。",
      );
      delete next[credentialKey];
    } else if (credential) {
      requireValue(
        !envValue(credentialKey),
        "应用 ID 由环境变量管理，请在那里修改。",
      );
      next[credentialKey] = credential;
    }

    for (const [id, keys] of Object.entries(fields)) {
      const model = byId.get(id);
      const endpoint = String(model.endpoint || "").trim();
      const modelName = String(model.model || "").trim();
      requireValue(endpoint.length <= 2000, invalidKey(`${id} 地址`));
      requireValue(modelName.length <= 200, invalidKey(`${id} 名称`));
      requireValue(!/[\r\n]/.test(modelName), invalidKey(`${id} 名称`));
      if (!envValue(keys.endpoint)) next[keys.endpoint] = endpoint;
      else
        requireValue(
          endpoint ===
            this.gateway.status().models.find((entry) => entry.id === id)
              .endpoint,
          `${id} 地址由环境变量管理，请在那里修改。`,
        );
      if (!envValue(keys.model)) next[keys.model] = modelName;
      else
        requireValue(
          modelName ===
            this.gateway.status().models.find((entry) => entry.id === id).model,
          `${id} 名称由环境变量管理，请在那里修改。`,
        );
    }
    if (!envValue(timeoutKey))
      next[timeoutKey] = String(Number(input.timeoutMs));
    else
      requireValue(
        Number(input.timeoutMs) ===
          Number(this.gateway.status().models[0].timeoutMs),
        "等待时间由环境变量管理，请在那里修改。",
      );

    for (const id of Object.keys(fields)) {
      const model = byId.get(id);
      const endpoint =
        envValue(fields[id].endpoint) || next[fields[id].endpoint];
      const modelName =
        envValue(fields[id].model) || next[fields[id].model] || "";
      let parsed;
      try {
        parsed = new URL(endpoint);
      } catch {
        throw invalidKey(`${id} 地址`);
      }
      requireValue(
        parsed.protocol === "https:" &&
          !parsed.username &&
          !parsed.password &&
          !parsed.search &&
          !parsed.hash &&
          parsed.pathname.endsWith("/chat/completions") &&
          !/[\r\n]/.test(modelName),
        `${id} 需要有效的 HTTPS 对话接口地址。`,
      );
      if (!envValue(fields[id].endpoint))
        next[fields[id].endpoint] = parsed.href;
    }

    const file = path.join(this.root, ".local", "models.env");
    const directory = path.dirname(file);
    fs.mkdirSync(directory, { recursive: true });
    const contents =
      Object.entries(next)
        .map(([key, value]) => `${key}=${JSON.stringify(String(value))}`)
        .join("\n") + "\n";
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, contents, { encoding: "utf8", mode: 0o600 });
      fs.renameSync(temporary, file);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }

    this.gateway.replaceConfigs(
      loadModelConfig({ root: this.root, env: this.env }),
    );
    return this.status();
  }
}

function fieldsModelId(value) {
  return Object.hasOwn(fields, value);
}
