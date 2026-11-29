// electron-builder afterPack hook (Linux): put a tiny launcher in front of the
// Electron binary that passes --no-sandbox.
//
// Inside an AppImage, Chromium's sandbox helper can't be setuid, and recent
// Ubuntu releases block the unprivileged user-namespace fallback, so the app
// would quit on launch. The switch has to be on the command line because
// Chromium sets up its sandbox before any of the app's JavaScript runs. The
// window only ever loads the game's own bundled files.
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return;
  const exe = context.packager.executableName;
  const bin = path.join(context.appOutDir, exe);
  fs.renameSync(bin, `${bin}.bin`);
  fs.writeFileSync(bin, `#!/bin/sh\nexec "$(dirname "$(readlink -f "$0")")/${exe}.bin" --no-sandbox "$@"\n`, { mode: 0o755 });
};
