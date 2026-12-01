require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { notarize } = require('@electron/notarize');

module.exports = async function (params) {
  if (process.platform !== 'darwin') {
    return;
  }

  console.log('afterSign hook triggered', params);

  // The pull-request release build has no Apple credentials and builds an unsigned
  // app. It opts out here explicitly so that a release build with missing
  // credentials still fails.
  if (process.env.MOSS_SKIP_NOTARIZE === '1') {
    console.log('MOSS_SKIP_NOTARIZE=1, skipping notarization');
    return;
  }

  const appId = params.packager.appInfo.macBundleIdentifier;

  const appPath = path.join(params.appOutDir, `${params.packager.appInfo.productFilename}.app`);
  if (!fs.existsSync(appPath)) {
    console.log('skip');
    return;
  }

  console.log(`Notarizing ${appId} found at ${appPath}`);

  await notarize({
    appBundleId: appId,
    appPath: appPath,
    appleId: process.env.APPLE_ID_EMAIL,
    appleIdPassword: process.env.APPLE_ID_PASSWORD,
    teamId: process.env.APPLE_TEAM_ID,
  });
  console.log(`Done notarizing ${appId}`);
};
