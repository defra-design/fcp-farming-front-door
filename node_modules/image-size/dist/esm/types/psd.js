export const PSD = {
    validate: (view) => view.is(0, '8BPS'),
    calculate: (view) => ({
        height: view.u32be(14),
        width: view.u32be(18),
    }),
};
