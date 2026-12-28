// What the user chose, shared by the menu and all modes and kept in the browser: the mode, the fighter, the graphics tier and what is known about it (`quality`, see quality.js). The address can ask for another fighter or tier: ?fighter=kaiju01&tier=low
const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const KEY = 'kaiju-playground', first = { fighter: 'jaeger01', tier: phone ? 'medium' : 'high' }, kept = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const asked = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k, v]) => ['fighter', 'tier'].includes(k) && v)), now = { ...first, ...kept(), ...asked };
export const chosen = () => ({ ...now });
export const choose = change => { Object.assign(now, change); try { localStorage.setItem(KEY, JSON.stringify(now)); } catch {} };
