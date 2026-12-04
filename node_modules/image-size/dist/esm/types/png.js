import { readExifOrientation } from './exif.js';
const pngSignature = 'PNG\r\n\x1a\n';
const pngImageHeaderChunkName = 'IHDR';
const pngExifChunkName = 'eXIf';
const pngFriedChunkName = 'CgBI';
function findExifChunk(view) {
    let offset = 8;
    while (offset + 8 < view.byteLength) {
        const length = view.u32be(offset);
        if (view.is(offset + 4, pngExifChunkName)) {
            return offset + 8;
        }
        if (view.is(offset + 4, 'IDAT') || view.is(offset + 4, 'IEND')) {
            return undefined;
        }
        offset += 12 + length;
    }
    return undefined;
}
export const PNG = {
    validate(view) {
        if (view.is(1, pngSignature)) {
            const validChunkName = view.is(12, pngFriedChunkName)
                ? view.is(28, pngImageHeaderChunkName)
                : view.is(12, pngImageHeaderChunkName);
            if (!validChunkName) {
                throw new TypeError('Invalid PNG');
            }
            return true;
        }
        return false;
    },
    calculate(view) {
        if (view.is(12, pngFriedChunkName)) {
            return {
                height: view.u32be(36),
                width: view.u32be(32),
            };
        }
        const exifChunkOffset = findExifChunk(view);
        const orientation = exifChunkOffset
            ? readExifOrientation(view, exifChunkOffset)
            : undefined;
        return {
            height: view.u32be(20),
            ...(orientation ? { orientation } : {}),
            width: view.u32be(16),
        };
    },
};
