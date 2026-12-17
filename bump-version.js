import fs from "fs";
import path from "path";

const bumpType = process.argv[2] || "patch"; // "patch" | "minor" | "major"
const pkgPath = path.resolve("package.json");
const indexPath = path.resolve("index.js");

const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
const [major, minor, patch] = pkg.version.split(".").map(Number);

let nextVersion;
if (bumpType === "major") {
  nextVersion = `${major + 1}.0.0`;
} else if (bumpType === "minor") {
  nextVersion = `${major}.${minor + 1}.0`;
} else {
  nextVersion = `${major}.${minor}.${patch + 1}`;
}

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

if (fs.existsSync(indexPath)) {
  const indexContent = fs.readFileSync(indexPath, "utf8");
  const updated = indexContent.replace(
    /\.version\(["'][^"']+["']\)/,
    `.version("${nextVersion}")`,
  );
  fs.writeFileSync(indexPath, updated);
}

console.log(`✅ Version bumped to ${nextVersion}`);
