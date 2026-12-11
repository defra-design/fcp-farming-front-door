const PNMTypes = {
    P1: 'pbm/ascii',
    P2: 'pgm/ascii',
    P3: 'ppm/ascii',
    P4: 'pbm',
    P5: 'pgm',
    P6: 'ppm',
    P7: 'pam',
    PF: 'pfm',
};
const PNM_CODES = new Map(Object.entries(PNMTypes).map(([signature, type]) => [
    signature.charCodeAt(0) * 256 + signature.charCodeAt(1),
    type,
]));
const signatureAt = (view) => view.byteLength < 2 ? -1 : view.u8(0) * 256 + view.u8(1);
const PAM_LINE_LIMIT = 16;
const isWhitespace = (byte) => byte === 32 || byte === 9 || byte === 10 || byte === 13;
const isEndOfLine = (byte) => byte === 10 || byte === 13;
const handlers = {
    default: (view) => {
        const tokens = [];
        let token = '';
        let inComment = false;
        for (let i = 2; i < view.byteLength && tokens.length < 2; i++) {
            const byte = view.u8(i);
            if (inComment) {
                inComment = !isEndOfLine(byte);
            }
            else if (byte === 35) {
                inComment = true;
            }
            else if (isWhitespace(byte)) {
                if (token) {
                    tokens.push(token);
                    token = '';
                }
            }
            else {
                token += String.fromCharCode(byte);
            }
        }
        if (token && tokens.length < 2)
            tokens.push(token);
        if (tokens.length < 2) {
            throw new TypeError('Invalid PNM');
        }
        return {
            width: Number.parseInt(tokens[0], 10),
            height: Number.parseInt(tokens[1], 10),
        };
    },
    pam: (view) => {
        const size = {};
        let line = '';
        let skipLine = false;
        for (let i = 0; i < view.byteLength && !(size.height && size.width); i++) {
            const byte = view.u8(i);
            if (!isEndOfLine(byte)) {
                if (line.length < PAM_LINE_LIMIT) {
                    line += String.fromCharCode(byte);
                }
                else {
                    skipLine = true;
                }
                continue;
            }
            if (line && !skipLine) {
                const [key, value] = line.split(' ');
                if (key && value) {
                    size[key.toLowerCase()] = Number.parseInt(value, 10);
                }
            }
            line = '';
            skipLine = false;
        }
        if (size.height && size.width) {
            return {
                height: size.height,
                width: size.width,
            };
        }
        throw new TypeError('Invalid PAM');
    },
};
export const PNM = {
    validate: (view) => PNM_CODES.has(signatureAt(view)),
    calculate(view) {
        const type = PNM_CODES.get(signatureAt(view));
        const handler = (type && handlers[type]) || handlers.default;
        return handler(view);
    },
};
