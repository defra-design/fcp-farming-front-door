export const KTX = {
    validate: (view) => view.is(1, 'KTX 11') || view.is(1, 'KTX 20'),
    calculate: (view) => {
        const type = view.u8(5) === 0x31 ? 'ktx' : 'ktx2';
        const offset = type === 'ktx' ? 36 : 20;
        return {
            height: view.u32le(offset + 4),
            width: view.u32le(offset),
            type,
        };
    },
};
