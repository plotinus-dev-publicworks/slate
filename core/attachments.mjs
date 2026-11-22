export const maxImageBytes = 20 * 1024 * 1024;
export const imageTypes = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
});
const imageId = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const imageLink = `!\\[([^\\]\\n]*)\\]\\(slate-image:(${imageId})\\)`;
export const imageReference = new RegExp(imageLink, 'g');
export const imageLine = new RegExp(`^${imageLink}$`, 'gm');
export const imageDestination = new RegExp(`^slate-image:(${imageId})$`);
export const validImageId = id => typeof id === 'string' && imageDestination.test(`slate-image:${id}`);
export const imageMarkdown = id => `![Image](slate-image:${id})`;
export const imageText = text => text.includes('](slate-image:') ? text.replace(imageReference, (_, alt) => alt || 'Image') : text;
export const imageIds = text => new Set(Array.from(text.matchAll(imageReference), match => match[2]));

export function isRaster(bytes, type) {
  const startsAt = (offset, signature) => signature.every((byte,index) => bytes[offset+index] === byte);
  switch (type) {
    case 'image/png': return startsAt(0, [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
    case 'image/jpeg': return startsAt(0, [0xff,0xd8,0xff]);
    case 'image/gif': return startsAt(0, [0x47,0x49,0x46,0x38]) && (bytes[4]===0x37 || bytes[4]===0x39) && bytes[5]===0x61;
    case 'image/webp': return startsAt(0, [0x52,0x49,0x46,0x46]) && startsAt(8, [0x57,0x45,0x42,0x50]);
    default: return false;
  }
}
