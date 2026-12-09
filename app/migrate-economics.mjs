import path from "node:path";
import { fileURLToPath } from "node:url";
import { runEconomicsMigration } from "../backend/modules/training/archive/migrate-economics.mjs";
export * from "../backend/modules/training/archive/migrate-economics.mjs";
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(await runEconomicsMigration(process.argv[2] || "D:\\浏览器", undefined, console.log), null, 2));
