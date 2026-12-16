import type {WinModelArtifact, WinPrediction} from './types.ts';

export const DEFAULT_SIGMOID_CLIP = 35.0;

export function sigmoid(z: number, clip = DEFAULT_SIGMOID_CLIP): number {
    const clamped = Math.max(-clip, Math.min(clip, z));
    return 1.0 / (1.0 + Math.exp(-clamped));
}

export function quantileLinear(sorted: readonly number[], q: number): number {
    const n = sorted.length;
    if (n === 0) {
        return 0.5;
    }
    const first = sorted[0];
    if (n === 1 || first === undefined) {
        return first ?? 0.5;
    }
    const pos = (q / 100.0) * (n - 1);
    const loIdx = Math.floor(pos);
    const hiIdx = Math.ceil(pos);
    const frac = pos - loIdx;
    const loVal = sorted[loIdx] ?? first;
    const hiVal = sorted[hiIdx] ?? loVal;
    return loVal + frac * (hiVal - loVal);
}

export function predict(
    features: readonly number[],
    model: WinModelArtifact,
): WinPrediction {
    const mu = model.scaler.mu;
    const sigma = model.scaler.sigma;
    const expectedLen = mu.length;

    if (features.length !== expectedLen || sigma.length !== expectedLen) {
        throw new Error(
            `Feature length mismatch: got ${features.length}, expected ${expectedLen}.`,
        );
    }

    if (model.members.length === 0) {
        return {p: 0.5, lo: 0.5, hi: 0.5};
    }

    const clip = model.constants.sigmoidClip;
    const standardized = new Array<number>(expectedLen);
    for (let i = 0; i < expectedLen; i += 1) {
        const xVal = features[i] ?? 0;
        const muVal = mu[i] ?? 0;
        const sdVal = sigma[i] ?? 1;
        standardized[i] = sdVal === 0 ? 0 : (xVal - muVal) / sdVal;
    }

    const memberProbs: number[] = [];
    for (const member of model.members) {
        let z = member.intercept;
        for (let i = 0; i < expectedLen; i += 1) {
            z += (standardized[i] ?? 0) * (member.coef[i] ?? 0);
        }
        const calZ = member.calA * z + member.calB;
        memberProbs.push(sigmoid(calZ, clip));
    }

    memberProbs.sort((a, b) => a - b);

    return {
        p: quantileLinear(memberProbs, 50),
        lo: quantileLinear(memberProbs, 10),
        hi: quantileLinear(memberProbs, 90),
    };
}
