import { fourCC } from './utils.js';
const SIZE_HEADER = 4 + 4;
const FILE_LENGTH_OFFSET = 4;
const ENTRY_LENGTH_OFFSET = 4;
const ICON_TYPE_SIZE = {
    ICON: 32,
    'ICN#': 32,
    'icm#': 16,
    icm4: 16,
    icm8: 16,
    ic04: 16,
    ic05: 32,
    'ics#': 16,
    ics4: 16,
    ics8: 16,
    is32: 16,
    s8mk: 16,
    icp4: 16,
    icl4: 32,
    icl8: 32,
    il32: 32,
    l8mk: 32,
    icp5: 32,
    ic11: 32,
    'ich#': 48,
    ich4: 48,
    ich8: 48,
    ih32: 48,
    h8mk: 48,
    icp6: 64,
    ic12: 32,
    it32: 128,
    t8mk: 128,
    ic07: 128,
    ic08: 256,
    ic13: 256,
    ic09: 512,
    ic14: 512,
    ic10: 1024,
};
const ICON_TYPES = new Map(Object.entries(ICON_TYPE_SIZE).map(([type, size]) => [
    fourCC(type),
    { size, type },
]));
export const ICNS = {
    validate: (view) => view.is(0, 'icns'),
    calculate(view) {
        const fileLength = view.u32be(FILE_LENGTH_OFFSET);
        let imageOffset = SIZE_HEADER;
        const images = [];
        while (imageOffset < fileLength && imageOffset < view.byteLength) {
            const imageLengthOffset = imageOffset + ENTRY_LENGTH_OFFSET;
            if (imageLengthOffset + 4 > view.byteLength) {
                throw new TypeError('Invalid ICNS');
            }
            const entryLength = view.u32be(imageLengthOffset);
            if (entryLength < 8) {
                throw new TypeError('Invalid ICNS');
            }
            const icon = ICON_TYPES.get(view.u32be(imageOffset));
            if (icon === undefined) {
                throw new TypeError('Invalid ICNS, unsupported icon type');
            }
            images.push({ width: icon.size, height: icon.size, type: icon.type });
            imageOffset += entryLength;
        }
        if (images.length === 0) {
            throw new TypeError('Invalid ICNS, no sizes found');
        }
        return {
            width: images[0].width,
            height: images[0].height,
            ...(images.length > 1 ? { images } : {}),
        };
    },
};
