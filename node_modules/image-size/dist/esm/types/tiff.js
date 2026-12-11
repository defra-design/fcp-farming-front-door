const CONSTANTS = {
    TAG: {
        WIDTH: 256,
        HEIGHT: 257,
        COMPRESSION: 259,
        ORIENTATION: 274,
    },
    TYPE: {
        SHORT: 3,
        LONG: 4,
        LONG8: 16,
    },
    ENTRY_SIZE: {
        STANDARD: 12,
        BIG: 20,
    },
    COUNT_SIZE: {
        STANDARD: 2,
        BIG: 8,
    },
};
function readTagValue(view, type, offset, le) {
    switch (type) {
        case CONSTANTS.TYPE.SHORT:
            return view.getUint16(offset, le);
        case CONSTANTS.TYPE.LONG:
            return view.getUint32(offset, le);
        case CONSTANTS.TYPE.LONG8: {
            const value = Number(view.getBigUint64(offset, le));
            if (value > Number.MAX_SAFE_INTEGER) {
                throw new TypeError('Invalid Tiff. Value too large');
            }
            return value;
        }
        default:
            return 0;
    }
}
function extractTags(view, startOffset, { isBigEndian, isBigTiff }) {
    const tags = {};
    const entrySize = isBigTiff
        ? CONSTANTS.ENTRY_SIZE.BIG
        : CONSTANTS.ENTRY_SIZE.STANDARD;
    const valueOffset = isBigTiff ? 12 : 8;
    const le = !isBigEndian;
    for (let offset = startOffset; offset + entrySize < view.byteLength; offset += entrySize) {
        const code = view.getUint16(offset, le);
        const type = view.getUint16(offset + 2, le);
        const length = isBigTiff
            ? Number(view.getBigUint64(offset + 4, le))
            : view.getUint32(offset + 4, le);
        if (code === 0)
            break;
        if (length === 1 &&
            (type === CONSTANTS.TYPE.SHORT ||
                type === CONSTANTS.TYPE.LONG ||
                (isBigTiff && type === CONSTANTS.TYPE.LONG8))) {
            tags[code] = readTagValue(view, type, offset + valueOffset, le);
        }
    }
    return tags;
}
function determineFormat(view) {
    const isBigEndian = view.is(0, 'MM');
    const version = view.getUint16(2, !isBigEndian);
    return {
        isBigEndian,
        isBigTiff: version === 43,
    };
}
function validateBigTIFFHeader(view, isBigEndian) {
    const le = !isBigEndian;
    const byteSize = view.getUint16(4, le);
    const reserved = view.getUint16(6, le);
    if (byteSize !== 8 || reserved !== 0) {
        throw new TypeError('Invalid BigTIFF header');
    }
}
const signatures = new Set([
    0x49492a00,
    0x4d4d002a,
    0x49492b00,
    0x4d4d002b,
]);
export const TIFF = {
    validate: (view) => signatures.has(view.u32be(0)),
    calculate(view) {
        const format = determineFormat(view);
        if (format.isBigTiff) {
            validateBigTIFFHeader(view, format.isBigEndian);
        }
        const entryCountSize = format.isBigTiff
            ? CONSTANTS.COUNT_SIZE.BIG
            : CONSTANTS.COUNT_SIZE.STANDARD;
        const le = !format.isBigEndian;
        const ifdOffset = format.isBigTiff
            ? Number(view.getBigUint64(8, le))
            : view.getUint32(4, le);
        const tags = extractTags(view, ifdOffset + entryCountSize, format);
        const info = {
            height: tags[CONSTANTS.TAG.HEIGHT],
            width: tags[CONSTANTS.TAG.WIDTH],
            type: format.isBigTiff ? 'bigtiff' : 'tiff',
        };
        if (tags[CONSTANTS.TAG.COMPRESSION]) {
            info.compression = tags[CONSTANTS.TAG.COMPRESSION];
        }
        if (tags[CONSTANTS.TAG.ORIENTATION]) {
            info.orientation = tags[CONSTANTS.TAG.ORIENTATION];
        }
        if (!info.width || !info.height) {
            throw new TypeError('Invalid Tiff. Missing tags');
        }
        return info;
    },
};
