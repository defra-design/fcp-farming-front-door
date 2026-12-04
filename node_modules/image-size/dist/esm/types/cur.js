import { ICO } from './ico.js';
const TYPE_CURSOR = 2;
export const CUR = {
    validate(view) {
        const reserved = view.u16le(0);
        const imageCount = view.u16le(4);
        if (reserved !== 0 || imageCount === 0)
            return false;
        const imageType = view.u16le(2);
        return imageType === TYPE_CURSOR;
    },
    calculate: (view) => ICO.calculate(view),
};
