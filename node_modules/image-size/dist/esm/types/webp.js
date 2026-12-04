function calculateExtended(view) {
    return {
        height: 1 + view.u24le(27),
        width: 1 + view.u24le(24),
    };
}
function calculateLossless(view) {
    return {
        height: 1 +
            (((view.u8(24) & 0xf) << 10) |
                (view.u8(23) << 2) |
                ((view.u8(22) & 0xc0) >> 6)),
        width: 1 + (((view.u8(22) & 0x3f) << 8) | view.u8(21)),
    };
}
function calculateLossy(view) {
    return {
        height: view.i16le(28) & 0x3fff,
        width: view.i16le(26) & 0x3fff,
    };
}
export const WEBP = {
    validate(view) {
        return view.is(0, 'RIFF') && view.is(8, 'WEBP') && view.is(12, 'VP8');
    },
    calculate(view) {
        if (view.is(12, 'VP8X')) {
            const extendedHeader = view.u8(20);
            const validStart = (extendedHeader & 0xc0) === 0;
            const validEnd = (extendedHeader & 0x01) === 0;
            if (validStart && validEnd) {
                return calculateExtended(view);
            }
            throw new TypeError('Invalid WebP');
        }
        if (view.is(12, 'VP8 ') && view.u8(20) !== 0x2f) {
            return calculateLossy(view);
        }
        const signature = view.u8(23) !== 0x9d || view.u8(24) !== 0x01 || view.u8(25) !== 0x2a;
        if (view.is(12, 'VP8L') && signature) {
            return calculateLossless(view);
        }
        throw new TypeError('Invalid WebP');
    },
};
