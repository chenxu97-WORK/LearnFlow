import path from "node:path";
import { fileURLToPath } from "node:url";
import { createModelGateway } from "../backend/platform/llm/index.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const gateway = createModelGateway({ root });
const id = process.argv[2];
if (!id) {
  console.log(JSON.stringify(gateway.status(), null, 2));
  console.log(
    "连接检测：node scripts/check-models.mjs qwen4-max 或 deepseek-v4.1-flash",
  );
} else {
  try {
    console.log(JSON.stringify(await gateway.check(id), null, 2));
  } catch (error) {
    console.error(`${error.code || "MODEL_CONFIG"}: ${error.message}`);
    process.exitCode = 1;
  }
}
