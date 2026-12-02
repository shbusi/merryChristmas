// Small inline icons (currentColor), so nothing depends on emoji fonts or icon packs.
const base = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, focusable: false as const };
export const IconMic = () => <svg {...base}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>;
export const IconUpload = () => <svg {...base}><path d="M12 16V4M7 9l5-5 5 5M4 20h16" /></svg>;
export const IconCoins = () => <svg {...base}><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></svg>;
export const IconStar = () => <svg {...base}><path d="M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.4 9.4l6-.8z" /></svg>;
export const IconUser = () => <svg {...base}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
export const IconGlobe = () => <svg {...base} width={16} height={16}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>;
export const IconKey = () => <svg {...base}><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></svg>;
export const IconPlay = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable={false}><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>;
export const Mark = () => ( // brand mark: a flame / voice inside a round window
  <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden focusable={false}>
    <circle cx="16" cy="16" r="15" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M16 6c4 4.5 6 7.5 6 11a6 6 0 0 1-12 0c0-2 1-3.8 2.4-5.2.3 1.7 1 2.7 2 3.2C14 12 14.6 9 16 6z" fill="currentColor" />
  </svg>
);
