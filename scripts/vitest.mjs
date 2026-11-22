// Windows workaround: VS Code may open the folder as "c:\..." while Node
// resolves modules as "C:\...". Vitest then loads two copies of itself and
// fails with "failed to find the runner". Normalize the drive letter first.
import { spawnSync } from "node:child_process";
import path from "node:path";

const cwd = process.cwd().replace(/^[a-z]:/, (d) => d.toUpperCase());
const vitestBin = path.join(cwd, "node_modules", "vitest", "vitest.mjs");
const { status } = spawnSync(process.execPath, [vitestBin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(status ?? 1);
