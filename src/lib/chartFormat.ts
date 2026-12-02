/* Validated categorical order on the dark surface (#111017): violet, pink, coral, teal */
export const SERIES = ["#7B66FF", "#E8409F", "#E07A52", "#2FA89D"];
export const SEQ = ["#2A2550", "#3B3290", "#5444D6", "#7B66FF", "#B3A6FF"]; // one hue, dark to light

export const compact = (v: number, cur = "AED") => {
  const a = Math.abs(v);
  const s = a >= 1e6 ? `${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : a >= 1e3 ? `${Math.round(v / 1e3)}K` : `${Math.round(v)}`;
  return cur ? `${cur} ${s}` : s;
};
