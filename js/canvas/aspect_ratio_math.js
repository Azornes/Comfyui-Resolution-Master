export function gcd(a, b) {
    const positiveInteger = value => {
        const n = Math.abs(Math.floor(Number(value)));
        return Number.isFinite(n) && n > 0 ? n : 1;
    };
    a = positiveInteger(a);
    b = positiveInteger(b);

    while (b !== 0) {
        const t = a % b;
        a = b;
        b = t;
    }
    return a;
}

export function aspectRatioString(width, height) {
    const divisor = gcd(width, height);
    return `${width / divisor}:${height / divisor}`;
}
