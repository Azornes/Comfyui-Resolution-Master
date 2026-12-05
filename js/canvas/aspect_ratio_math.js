export function gcd(a, b) {
    a = Math.abs(Math.floor(Number(a))) || 1;
    b = Math.abs(Math.floor(Number(b))) || 1;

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
