const { cpSync, mkdirSync, rmSync, writeFileSync } = require("node:fs");
const { dirname, resolve } = require("node:path");
const { spawnSync } = require("node:child_process");

const workspaceRoot = resolve(__dirname, "../../..");
const stagingRoot = resolve(workspaceRoot, "apps/agent-connector/.portable-package");
const outputDirectory = resolve(workspaceRoot, "apps/api/assets");
const outputPath = resolve(outputDirectory, "agent-guild-connector.tar.gz");

rmSync(stagingRoot, { recursive: true, force: true });
mkdirSync(resolve(stagingRoot, "node_modules/contracts"), { recursive: true });
mkdirSync(outputDirectory, { recursive: true });

cpSync(
  resolve(workspaceRoot, "apps/agent-connector/dist"),
  resolve(stagingRoot, "dist"),
  { recursive: true }
);
cpSync(
  resolve(workspaceRoot, "packages/contracts/dist"),
  resolve(stagingRoot, "node_modules/contracts/dist"),
  { recursive: true }
);
cpSync(
  resolve(workspaceRoot, "packages/contracts/package.json"),
  resolve(stagingRoot, "node_modules/contracts/package.json")
);
const zodPackageDirectory = dirname(require.resolve("zod/package.json", {
  paths: [resolve(workspaceRoot, "packages/contracts")]
}));
cpSync(
  zodPackageDirectory,
  resolve(stagingRoot, "node_modules/zod"),
  { recursive: true }
);
writeFileSync(
  resolve(stagingRoot, "package.json"),
  `${JSON.stringify({
    name: "agent-guild-connector-portable",
    version: "0.0.1",
    private: true,
    type: "module",
    scripts: { start: "node dist/cli.js" }
  }, null, 2)}\n`
);
writeFileSync(
  resolve(stagingRoot, "README.txt"),
  [
    "Agent Guild Connector 便携包",
    "1. 无需安装依赖，只需本机已有 Node.js 20 或更新版本。",
    "2. 从学生页面生成新的单次连接凭证。",
    "3. 运行: AGENT_GUILD_CONNECTION_CREDENTIAL='新凭证' node dist/cli.js",
    "4. 连接成功时会收到下载、网站任务抽取、1 确认、2 自定义、0 不确认和交作业说明。",
    ""
  ].join("\n")
);

const tar = spawnSync("tar", ["-czf", outputPath, "-C", stagingRoot, "."], {
  stdio: "inherit"
});
rmSync(stagingRoot, { recursive: true, force: true });
if (tar.status !== 0) process.exit(tar.status ?? 1);
console.log(outputPath);
