const decoder = new TextDecoder();
export class View extends DataView {
    static from(input) {
        return new View(input.buffer, input.byteOffset, input.length);
    }
    bytes() {
        return new Uint8Array(this.buffer, this.byteOffset, this.byteLength);
    }
    utf8(start = 0, end = this.byteLength) {
        const from = Math.max(0, Math.min(start, this.byteLength));
        const length = Math.max(0, Math.min(end, this.byteLength) - from);
        return decoder.decode(new DataView(this.buffer, this.byteOffset + from, length));
    }
    hex(start = 0, end = this.byteLength) {
        let out = '';
        for (let i = start; i < Math.min(end, this.byteLength); i++) {
            out += this.getUint8(i).toString(16).padStart(2, '0');
        }
        return out;
    }
    is(offset, text) {
        if (offset < 0 || offset + text.length > this.byteLength)
            return false;
        for (let i = 0; i < text.length; i++) {
            if (this.getUint8(offset + i) !== text.charCodeAt(i))
                return false;
        }
        return true;
    }
    u8(offset) {
        return this.getUint8(offset);
    }
    i16le(offset) {
        return this.getInt16(offset, true);
    }
    u16be(offset) {
        return this.getUint16(offset, false);
    }
    u16le(offset) {
        return this.getUint16(offset, true);
    }
    u24le(offset) {
        return this.getUint16(offset, true) + (this.getUint8(offset + 2) << 16);
    }
    i32le(offset) {
        return this.getInt32(offset, true);
    }
    u32be(offset) {
        return this.getUint32(offset, false);
    }
    u32le(offset) {
        return this.getUint32(offset, true);
    }
    u64be(offset) {
        return this.getBigUint64(offset, false);
    }
    u64le(offset) {
        return this.getBigUint64(offset, true);
    }
}
