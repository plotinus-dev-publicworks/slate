import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {Data, NtExecutable, NtExecutableResource, Resource} from 'resedit';

const [exePath = 'release/win-unpacked/Slate.exe', iconPath = 'build/icon.ico'] = process.argv.slice(2);
const iconHash = icon => createHash('sha256')
  .update(Buffer.from('generate' in icon ? icon.generate() : icon.bin))
  .digest('hex');
const executable = NtExecutable.from(readFileSync(exePath), {ignoreCert: true});
const {entries} = NtExecutableResource.from(executable);
const [primaryIcon] = Resource.IconGroupEntry.fromEntries(entries);
const embedded = primaryIcon?.getIconItemsFromEntries(entries).map(iconHash).sort();
const expected = Data.IconFile.from(readFileSync(iconPath)).icons.map(item => iconHash(item.data)).sort();

assert.ok(expected.length, `No icon images in ${iconPath}`);
assert.deepEqual(embedded, expected, `${exePath} must contain all sizes of Slate's icon as its primary Windows icon`);
console.log(`Verified Slate's primary Windows icon (${expected.length} images) in ${exePath}`);
