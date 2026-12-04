const IMAGE_TYPES = new Set([1, 2, 3, 9, 10, 11]);
const COLOR_MAPPED_IMAGE_TYPES = new Set([1, 9]);
const PIXEL_DEPTHS = new Set([8, 15, 16, 24, 32]);
const isValidColorMapType = (colorMapType) => colorMapType <= 1;
const isValidImageType = (imageType) => IMAGE_TYPES.has(imageType);
const isColorMapped = (imageType) => COLOR_MAPPED_IMAGE_TYPES.has(imageType);
const hasMatchingColorMap = (colorMapType, colorMapped) => colorMapped === (colorMapType === 1);
const hasColorMapSpec = (view) => view.u16le(3) !== 0 || view.u16le(5) !== 0 || view.u8(7) !== 0;
const isValidPixelDepth = (depth) => PIXEL_DEPTHS.has(depth);
export const TGA = {
    validate(view) {
        const colorMapType = view.u8(1);
        if (!isValidColorMapType(colorMapType))
            return false;
        const imageType = view.u8(2);
        if (!isValidImageType(imageType))
            return false;
        const colorMapped = isColorMapped(imageType);
        if (!hasMatchingColorMap(colorMapType, colorMapped))
            return false;
        if (!colorMapped && hasColorMapSpec(view))
            return false;
        return isValidPixelDepth(view.u8(16));
    },
    calculate(view) {
        return {
            height: view.u16le(14),
            width: view.u16le(12),
        };
    },
};
