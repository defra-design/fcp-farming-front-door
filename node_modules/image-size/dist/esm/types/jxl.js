import { JXLStream } from './jxl-stream.js';
import { findBox } from './utils.js';
import { View } from './view.js';
function copyRange(view, start, end) {
    return new Uint8Array(view.buffer.slice(view.byteOffset + start, view.byteOffset + end));
}
function extractCodestream(view) {
    const jxlcBox = findBox(view, 'jxlc', 0);
    if (jxlcBox) {
        return copyRange(view, jxlcBox.offset + 8, jxlcBox.offset + jxlcBox.size);
    }
    return extractPartialCodestream(view);
}
const CODESTREAM_PREFIX = 16;
function extractPartialCodestream(view) {
    let codestream;
    let position = 0;
    let offset = 0;
    while (offset < view.byteLength) {
        const jxlpBox = findBox(view, 'jxlp', offset);
        if (!jxlpBox)
            break;
        if (jxlpBox.size < 12) {
            throw new TypeError('Invalid JXL');
        }
        codestream ??= new Uint8Array(CODESTREAM_PREFIX);
        const byteCount = Math.min(jxlpBox.size - 12, codestream.length - position);
        codestream.set(new Uint8Array(view.buffer, view.byteOffset + jxlpBox.offset + 12, byteCount), position);
        position += byteCount;
        if (position === CODESTREAM_PREFIX)
            break;
        offset = jxlpBox.offset + jxlpBox.size;
    }
    if (!codestream)
        return undefined;
    return codestream.subarray(0, position);
}
export const JXL = {
    validate(view) {
        if (!view.is(4, 'JXL '))
            return false;
        const ftypBox = findBox(view, 'ftyp', 0);
        if (!ftypBox)
            return false;
        return view.is(ftypBox.offset + 8, 'jxl ');
    },
    calculate(view) {
        const codestream = extractCodestream(view);
        if (codestream)
            return JXLStream.calculate(View.from(codestream));
        throw new TypeError('Invalid JXL');
    },
};
