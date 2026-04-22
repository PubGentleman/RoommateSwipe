const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

console.log("Building Expo web app...");
execSync("npx expo export --platform web --output-dir dist", {
  stdio: "inherit",
  env: { ...process.env },
});

const distIndex = path.join("dist", "index.html");
if (fs.existsSync(distIndex)) {
  console.log("Web build complete.");

  const webDir = path.join(__dirname, "..", "web");
  const distDir = path.join(__dirname, "..", "dist");
  const pages = ["privacy.html", "terms.html", "support.html", "roommate-profile.html", "landing.html", "admin.html"];
  for (const page of pages) {
    const src = path.join(webDir, page);
    const dest = path.join(distDir, page);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
      console.log(`Copied ${page} to dist/`);
    }
  }

  const adminSrc = path.join(webDir, "admin.html");
  const adminDir = path.join(distDir, "admin");
  if (fs.existsSync(adminSrc)) {
    if (!fs.existsSync(adminDir)) fs.mkdirSync(adminDir, { recursive: true });
    fs.copyFileSync(adminSrc, path.join(adminDir, "index.html"));
    console.log("Copied admin.html to dist/admin/index.html");
  }

  const fallback = path.join(distDir, "404.html");
  try {
    fs.copyFileSync(distIndex, fallback);
    console.log("Wrote dist/404.html (SPA fallback for client-side routes)");
  } catch (e) {
    console.warn("Could not write 404.html fallback:", e?.message || e);
  }

  console.log("Ready to deploy");
  process.exit(0);
} else {
  console.error("ERROR: Expo web export failed — dist/index.html not found.");
  process.exit(1);
}
