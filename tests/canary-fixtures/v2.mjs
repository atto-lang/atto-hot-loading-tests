export const manifest = Object.freeze({version:2,protocol:"counter-v1",supervisor:"control-v1",schema:1});
export function update(value,delta){return value+delta*2;}
