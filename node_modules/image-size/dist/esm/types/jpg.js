import { readExifOrientation } from './exif.js';
import { View } from './view.js';
const EXIF_MARKER = 'Exif';
const APP1_DATA_SIZE_BYTES = 2;
const EXIF_HEADER_BYTES = 6;
const BIG_ENDIAN_BYTE_ALIGN = 0x4d4d;
const LITTLE_ENDIAN_BYTE_ALIGN = 0x4949;
function validateExifBlock(view, blockOffset, blockLength) {
    const exifBlock = new View(view.buffer, view.byteOffset + blockOffset + APP1_DATA_SIZE_BYTES, blockLength - APP1_DATA_SIZE_BYTES);
    const byteAlign = exifBlock.u16be(EXIF_HEADER_BYTES);
    const isBigEndian = byteAlign === BIG_ENDIAN_BYTE_ALIGN;
    const isLittleEndian = byteAlign === LITTLE_ENDIAN_BYTE_ALIGN;
    if (isBigEndian || isLittleEndian) {
        return readExifOrientation(exifBlock, EXIF_HEADER_BYTES);
    }
}
export const JPG = {
    validate: (view) => view.u16be(0) === 0xffd8,
    calculate(view) {
        const firstMarker = view.byteLength >= 10 && view.u8(2) === 0xff ? view.u8(3) : undefined;
        if (firstMarker === 0xc0 || firstMarker === 0xc1 || firstMarker === 0xc2) {
            return { height: view.u16be(7), width: view.u16be(9) };
        }
        let offset = 4;
        let orientation;
        let next;
        while (offset < view.byteLength) {
            const blockLength = view.u16be(offset);
            if (offset + blockLength > view.byteLength) {
                throw new TypeError('Invalid JPG, exceeded buffer limits');
            }
            if (offset + blockLength + 9 > view.byteLength) {
                throw new TypeError('Invalid JPG, no size found');
            }
            if (view.u8(offset + blockLength) !== 0xff) {
                offset += 1;
                continue;
            }
            if (view.is(offset + 2, EXIF_MARKER)) {
                orientation = validateExifBlock(view, offset, blockLength);
            }
            next = view.u8(offset + blockLength + 1);
            if (next === 0xc0 || next === 0xc1 || next === 0xc2) {
                const height = view.u16be(offset + blockLength + 5);
                const width = view.u16be(offset + blockLength + 7);
                if (!orientation) {
                    return { height, width };
                }
                return {
                    height,
                    orientation,
                    width,
                };
            }
            offset += blockLength + 2;
        }
        throw new TypeError('Invalid JPG, no size found');
    },
};
