const fs = require("fs");
const path = require("path");

const publicIndex = path.join("public", "index.html");

if (fs.existsSync(publicIndex)) {
  const size = fs.statSync(publicIndex).size;
  console.log("Website files found in public/ (" + size + " bytes)");
  console.log("Ready to deploy");
  process.exit(0);
} else {
  console.error("ERROR: public/index.html not found. Copy website files from web/ into public/.");
  process.exit(1);
}
