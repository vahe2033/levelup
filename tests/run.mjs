import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
const vitest = new URL("../node_modules/vitest/vitest.mjs", import.meta.url);
if (existsSync(vitest)) {
  process.exitCode = spawnSync(process.execPath, [vitest.pathname, "run", "--globals"], {
    stdio: "inherit"
  }).status ?? 1;
} else {
  const temp = mkdtempSync(join(tmpdir(), "levelup-tests-"));
  try {
    const files = ["domain", "worker"].map(name => "tests/" + name + ".test.ts");
    const outputs = files.map(file => join(temp, file.split("/").pop().replace(/\.ts$/, ".mjs")));
    await build({
      entryPoints: files,
      outdir: temp,
      outExtension: {
        ".js": ".mjs"
      },
      platform: "node",
      format: "esm",
      target: "node24",
      bundle: true
    });
    for (const output of outputs) {
      const result = spawnSync(process.execPath, [output], {
        stdio: "inherit"
      });
      if (result.status !== 0) process.exitCode = result.status ?? 1;
    }
  } finally {
    rmSync(temp, {
      recursive: true,
      force: true
    });
  }
}
