import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const workspaceRoots = ["apps", "packages"];
const repoRoot = process.cwd();

function getWorkspacePackageJsonPaths() {
  const packageJsonPaths = [];

  for (const root of workspaceRoots) {
    const rootPath = path.join(repoRoot, root);
    let entries = [];

    try {
      entries = readdirSync(rootPath);
    } catch {
      continue;
    }

    for (const entry of entries) {
      const packagePath = path.join(rootPath, entry);
      const stats = statSync(packagePath, { throwIfNoEntry: false });
      if (!stats?.isDirectory()) continue;

      const packageJsonPath = path.join(packagePath, "package.json");
      const packageJsonStats = statSync(packageJsonPath, { throwIfNoEntry: false });
      if (packageJsonStats?.isFile()) {
        packageJsonPaths.push(packageJsonPath);
      }
    }
  }

  return packageJsonPaths;
}

function readPackageManifest(packageJsonPath) {
  const raw = readFileSync(packageJsonPath, "utf8");
  return JSON.parse(raw);
}

function getRemoteVersion(packageName) {
  try {
    const out = execFileSync("npm", ["view", packageName, "version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return out || null;
  } catch {
    return null;
  }
}

function publishPackage(packageName) {
  execFileSync(
    "pnpm",
    ["--filter", packageName, "publish", "--access", "public", "--no-git-checks", "--provenance"],
    { stdio: "inherit" },
  );
}

const manifests = getWorkspacePackageJsonPaths().map((packageJsonPath) => ({
  packageJsonPath,
  manifest: readPackageManifest(packageJsonPath),
}));

const publishable = manifests.filter(({ manifest }) => {
  return Boolean(manifest.name && manifest.version) && manifest.private !== true;
});

if (publishable.length === 0) {
  console.log("No publishable workspace packages found.");
  process.exit(0);
}

for (const { manifest, packageJsonPath } of publishable) {
  const packageName = manifest.name;
  const localVersion = manifest.version;
  const remoteVersion = getRemoteVersion(packageName);

  if (remoteVersion === localVersion) {
    console.log(`Skipping ${packageName}@${localVersion} (already published).`);
    continue;
  }

  console.log(
    `Publishing ${packageName}@${localVersion} from ${path.relative(repoRoot, packageJsonPath)}...`,
  );
  publishPackage(packageName);
}
