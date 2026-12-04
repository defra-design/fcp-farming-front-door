export const GIF = {
    validate: (view) => view.is(0, 'GIF8') &&
        (view.u8(4) === 0x37 || view.u8(4) === 0x39) &&
        view.u8(5) === 0x61,
    calculate: (view) => ({
        height: view.u16le(8),
        width: view.u16le(6),
    }),
};
