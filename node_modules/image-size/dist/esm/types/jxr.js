const TAG = {
    WIDTH: 0xbc80,
    HEIGHT: 0xbc81,
};
const IFD_ENTRY_SIZE = 12;
export const JXR = {
    validate: (view) => view.u32be(0) === 0x4949bc01,
    calculate(view) {
        const ifdOffset = view.u32le(4);
        const entryCount = view.u16le(ifdOffset);
        let width = 0;
        let height = 0;
        for (let i = 0; i < entryCount; i++) {
            const entry = ifdOffset + 2 + i * IFD_ENTRY_SIZE;
            const tag = view.u16le(entry);
            if (tag === TAG.WIDTH) {
                width = view.u32le(entry + 8);
            }
            else if (tag === TAG.HEIGHT) {
                height = view.u32le(entry + 8);
            }
        }
        return { width, height };
    },
};
