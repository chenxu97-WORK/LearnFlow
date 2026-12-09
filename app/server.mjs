import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../backend/api/server.mjs";
export { createApp, projectRoot, startServer } from "../backend/api/server.mjs";
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await startServer();
