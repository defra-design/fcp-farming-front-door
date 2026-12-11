export const EXIF_TAG = {
    ORIENTATION: 274,
};
export const EXIF_TYPE = {
    BYTE: 1,
    ASCII: 2,
    SHORT: 3,
    LONG: 4,
    RATIONAL: 5,
};
export const readExif = (view, offset = 0, wanted = Object.values(EXIF_TAG)) => {
    const le = view.is(offset, 'II');
    if (!le && !view.is(offset, 'MM'))
        return undefined;
    if (offset + 8 > view.byteLength)
        return undefined;
    const ifdOffset = view.getUint32(offset + 4, le);
    if (offset + ifdOffset + 2 > view.byteLength)
        return undefined;
    const entryCount = view.getUint16(offset + ifdOffset, le);
    const firstEntry = offset + ifdOffset + 2;
    if (firstEntry + entryCount * 12 > view.byteLength)
        return undefined;
    const tags = {};
    for (let i = 0; i < entryCount; i++) {
        const entry = firstEntry + i * 12;
        const tag = view.getUint16(entry, le);
        if (!wanted.includes(tag))
            continue;
        const type = view.getUint16(entry + 2, le);
        if (type !== EXIF_TYPE.SHORT && type !== EXIF_TYPE.LONG)
            continue;
        if (view.getUint32(entry + 4, le) !== 1)
            continue;
        const read = type === EXIF_TYPE.SHORT
            ? view.getUint16(entry + 8, le)
            : view.getUint32(entry + 8, le);
        tags[tag] = read;
    }
    return { byteOrder: le ? 'little-endian' : 'big-endian', tags };
};
export const readExifOrientation = (view, offset = 0) => readExif(view, offset)?.tags[EXIF_TAG.ORIENTATION];
