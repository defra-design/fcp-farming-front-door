export const BMP = {
    validate: (view) => view.is(0, 'BM'),
    calculate: (view) => ({
        height: Math.abs(view.i32le(22)),
        width: view.u32le(18),
    }),
};
