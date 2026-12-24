// Only portable appearance settings. Never import custom CSS, URLs or assets.
const numeric = {
  glassOpacity:[0,1], glassBlur:[0,64], borderRadius:[0,80], pillRadius:[0,999],
  borderWidth:[0,8], borderOpacity:[0,1], glowIntensity:[0,2], fontSizeScale:[75,150],
};
export function themeValues(input) {
  const values = {};
  if (!input || typeof input !== 'object') return values;
  for (const key of ['accentColor','textColor','bgColor','borderColor']) {
    if (typeof input[key] === 'string' && /^#[0-9a-f]{6}$/i.test(input[key])) values[key] = input[key];
  }
  for (const [key,[min,max]] of Object.entries(numeric)) {
    if (Number.isFinite(input[key]) && input[key] >= min && input[key] <= max) values[key] = input[key];
  }
  if (['solid','dotted','dashed','double','none'].includes(input.borderStyle)) values.borderStyle = input.borderStyle;
  if (['left','right'].includes(input.sidebarSide)) values.sidebarSide = input.sidebarSide;
  if (typeof input.fontPreset === 'string' && /^[a-z_-]{1,30}$/i.test(input.fontPreset)) values.fontPreset = input.fontPreset;
  return values;
}

