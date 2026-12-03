/**
 * This script extends the appRun script of an AppImage to disable SUID sandboxing.
 * Then repackages the AppImage and overwrites the latest-linux.yaml file with a new sha512 hash.
 *
 * The deb is published as electron-builder produces it: its postinst installs the
 * AppArmor profile that Ubuntu 24.04 and later need
 * (https://github.com/electron/electron/issues/41066). The script fails if that
 * profile is missing, so a template change cannot ship a deb that does not start.
 *
 * Set SKIP_LATEST_YAML=1 to run the AppImage modification and the deb check without
 * touching latest-linux.yml — used by the dev-release workflow, which
 * intentionally does not publish auto-updater metadata.
 */
import yaml from 'js-yaml';
import fs from 'fs';
import crypto from 'crypto';
import child_process from 'child_process';
import { appimagetoolEnv } from './appimagetool-env.mjs';

const electronBuilderYaml = yaml.load(fs.readFileSync('electron-builder.yml', 'utf-8'));
const packageJson = JSON.parse(fs.readFileSync('package.json'));
const appId = electronBuilderYaml.appId;
const appVersion = packageJson.version;

let arch;
let arch_linux;
let app_image_arch;
switch (process.arch) {
  case 'arm64':
    arch = 'arm64';
    app_image_arch = 'arm64';
    arch_linux = 'aarch64';
    break;
  case 'x64':
    arch = 'amd64';
    app_image_arch = 'x86_64';
    arch_linux = 'x86_64';
    break;
}

///////////////////////////////////////////////////////////////////////////////////////////////////

// AppImage extraction
const imageFileName = `${appId}-${appVersion}-${app_image_arch}.AppImage`;
const imageFilePath = `dist/${imageFileName}`;
const fileBytesBefore = fs.readFileSync(imageFilePath);
const sha512_before = crypto.createHash('sha512').update(fileBytesBefore).digest('base64');
console.log('  sha512 before modification: ', sha512_before);
console.log('fileSize before modification: ', fileBytesBefore.length);
const unpackDirectory = `squashfs-root`;
console.log('Unpacking appImage file for subsequent modification. This may take a while...');
const stdout = child_process.execSync(`${imageFilePath} --appimage-extract`);
console.log('appImage file unpacked.');

// Modify the postinst script
const posinstPath = `${unpackDirectory}/AppRun`;
const postinstScript = fs.readFileSync(posinstPath, 'utf-8');
const postinstScriptModified = postinstScript.replace(
  'exec "$BIN"',
  `ELECTRON_DISABLE_SANDBOX=1 exec "$BIN"`,
);
fs.writeFileSync(posinstPath, postinstScriptModified);
console.log('Wrote modified AppRun script:\n', postinstScriptModified);
// Package modified .AppImage file
if (!fs.existsSync(`appimagetool-${arch_linux}.AppImage`)) {
  const stdout42 = child_process.execSync(
    `wget https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-${arch_linux}.AppImage`,
  );
}
const stdout43 = child_process.execSync(`chmod +x appimagetool-${arch_linux}.AppImage`);
console.log('Re-packaging modified AppRun file...');
const stdout2 = child_process.execSync(
  `./appimagetool-${arch_linux}.AppImage ${unpackDirectory} ${imageFilePath}`,
  { env: appimagetoolEnv(process.env) },
);
fs.rmSync(unpackDirectory, { recursive: true, force: true });
console.log('Modified appImage file packaged.', stdout2.toString());

const fileBytes = fs.readFileSync(imageFilePath);
const sha512 = crypto.createHash('sha512').update(fileBytes).digest('base64');

///////////////////////////////////////////////////////////////////////////////////////////////////

// deb: confirm that the postinst installs the AppArmor profile
const debFileName = `${appId}-${appVersion}-${arch}.deb`;
const debFilePath = `dist/${debFileName}`;
const debPostinst = child_process
  .execSync(`dpkg-deb --ctrl-tarfile ${debFilePath} | tar -xO ./postinst`)
  .toString();
if (!debPostinst.includes(`/etc/apparmor.d/${appId}`)) {
  throw new Error(`deb postinst does not install the AppArmor profile /etc/apparmor.d/${appId}`);
}
const debFileBytes = fs.readFileSync(debFilePath);
const debSha512 = crypto.createHash('sha512').update(debFileBytes).digest('base64');

///////////////////////////////////////////////////////////////////////////////////////////////////

if (process.env.SKIP_LATEST_YAML) {
  console.log('SKIP_LATEST_YAML set — AppImage + deb patched, skipping latest-linux.yml update.');
  process.exit(0);
}

// Modify sha512 hashes of latest-linux.yaml
const latestYaml = yaml.load(
  fs.readFileSync(`dist/latest-linux${arch === 'arm64' ? '-arm64' : ''}.yml`),
);
console.log('latestYaml before modification:\n', latestYaml);

const files = []; //latestYaml.files.filter((file) => file.url !== imageFileName);
files.push({
  url: imageFileName,
  sha512,
  size: fileBytes.length,
  //blockMapSize: FIXME: Figure out how to get this value updated,
});
files.push({
  url: debFileName,
  sha512: debSha512,
  size: debFileBytes.length,
});

latestYaml.files = files;
latestYaml.sha512 = sha512;

console.log('\n\nsha512: ', sha512);
console.log('\n\nlatestYaml after modification:\n', latestYaml);

fs.writeFileSync(
  `latest-linux${arch === 'arm64' ? '-arm64' : ''}.yml`,
  yaml.dump(latestYaml, { lineWidth: -1 }),
  'utf-8',
);
console.log('\n Script update latest yaml DONE\n\n');
