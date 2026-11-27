import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

process.env.DOTENV_CONFIG_QUIET = "true";
const __here = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__here, "../.env"), quiet: true });
