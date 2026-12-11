export const DDS = {
    validate: (view) => view.u32le(0) === 0x20534444,
    calculate: (view) => ({
        height: view.u32le(12),
        width: view.u32le(16),
    }),
};
