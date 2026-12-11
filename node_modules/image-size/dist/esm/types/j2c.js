export const J2C = {
    validate: (view) => view.u32be(0) === 0xff4fff51,
    calculate: (view) => ({
        height: view.u32be(12),
        width: view.u32be(8),
    }),
};
