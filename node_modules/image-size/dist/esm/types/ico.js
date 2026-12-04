const TYPE_ICON = 1;
const SIZE_HEADER = 2 + 2 + 2;
const SIZE_IMAGE_ENTRY = 1 + 1 + 1 + 1 + 2 + 2 + 4 + 4;
function getSizeFromOffset(view, offset) {
    const value = view.u8(offset);
    return value === 0 ? 256 : value;
}
function getImageSize(view, imageIndex) {
    const offset = SIZE_HEADER + imageIndex * SIZE_IMAGE_ENTRY;
    return {
        height: getSizeFromOffset(view, offset + 1),
        width: getSizeFromOffset(view, offset),
    };
}
export const ICO = {
    validate(view) {
        const reserved = view.u16le(0);
        const imageCount = view.u16le(4);
        if (reserved !== 0 || imageCount === 0)
            return false;
        const imageType = view.u16le(2);
        return imageType === TYPE_ICON;
    },
    calculate(view) {
        const nbImages = view.u16le(4);
        if (SIZE_HEADER + nbImages * SIZE_IMAGE_ENTRY > view.byteLength) {
            throw new TypeError('Invalid ICO');
        }
        const imageSize = getImageSize(view, 0);
        if (nbImages === 1)
            return imageSize;
        const images = [];
        for (let imageIndex = 0; imageIndex < nbImages; imageIndex += 1) {
            images.push(getImageSize(view, imageIndex));
        }
        return {
            width: imageSize.width,
            height: imageSize.height,
            images: images,
        };
    },
};
