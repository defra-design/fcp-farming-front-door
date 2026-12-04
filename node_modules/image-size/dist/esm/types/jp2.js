import { findBox } from './utils.js';
export const JP2 = {
    validate(view) {
        if (!view.is(4, 'jP  '))
            return false;
        const ftypBox = findBox(view, 'ftyp', 0);
        if (!ftypBox)
            return false;
        return view.is(ftypBox.offset + 8, 'jp2 ');
    },
    calculate(view) {
        const jp2hBox = findBox(view, 'jp2h', 0);
        const ihdrBox = jp2hBox && findBox(view, 'ihdr', jp2hBox.offset + 8);
        if (ihdrBox) {
            return {
                height: view.u32be(ihdrBox.offset + 8),
                width: view.u32be(ihdrBox.offset + 12),
            };
        }
        throw new TypeError('Unsupported JPEG 2000 format');
    },
};
