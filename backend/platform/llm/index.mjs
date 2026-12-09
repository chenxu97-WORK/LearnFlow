import fs from "node:fs/promises";
import path from "node:path";
import { loadModelConfig } from "./config.mjs";
import { ModelGateway } from "./gateway.mjs";

export function createModelGateway({
  root,
  dataDir = path.join(root, ".local"),
  env,
  fetchImpl,
} = {}) {
  return new ModelGateway({
    configs: loadModelConfig({ root, env }),
    fetchImpl,
    audit: async (record) => {
      await fs.mkdir(dataDir, { recursive: true });
      await fs.appendFile(
        path.join(dataDir, "model-calls.jsonl"),
        JSON.stringify(record) + "\n",
      );
    },
  });
}
