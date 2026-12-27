// What the user chose, shared by all sections and kept in the browser: the fighter and the graphics tier.
const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', tier: phone ? 'medium' : 'high' };
export const chosen = () => { try { return { ...first, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { ...first }; } };
export const choose = change => { try { localStorage.setItem(KEY, JSON.stringify({ ...chosen(), ...change })); } catch {} };
