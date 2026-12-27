// What the user chose, shared by all sections and kept in the browser: the fighter and the graphics tier.
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', tier: 'high' };
export const chosen = () => { try { return { ...first, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...first }; } };
export const choose = change => { try { localStorage.setItem(KEY, JSON.stringify({ ...chosen(), ...change })); } catch {} };
