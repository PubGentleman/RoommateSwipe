const fs = require("fs");
const path = require("path");

const indexPath = path.join("static-build", "index.html");

if (fs.existsSync(indexPath)) {
  const size = fs.statSync(indexPath).size;
  console.log("Pre-built web export found (" + size + " bytes)");
  console.log("static-build/index.html exists — ready to deploy");
  process.exit(0);
}

console.log("No pre-built files found. Running Expo web export...");

const { execSync } = require("child_process");

try {
  if (fs.existsSync("static-build")) {
    fs.rmSync("static-build", { recursive: true });
  }

  execSync("npx expo export --platform web --output-dir static-build", {
    stdio: "inherit",
    timeout: 300000,
  });

  if (fs.existsSync(indexPath)) {
    console.log("Web export complete — ready to deploy");
    process.exit(0);
  } else {
    console.error("Web export did not produce index.html");
    process.exit(1);
  }
} catch (error) {
  console.error("Build failed:", error.message);
  process.exit(1);
}
