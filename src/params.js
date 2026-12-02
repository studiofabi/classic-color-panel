/*
 * Lumetri Color (AE.ADBE Lumetri) parameter map for Premiere Pro 27, found by probing the effect.
 * Index = position in component.getParam(i). Ranges and defaults follow the Premiere 26 Lumetri panel.
 * Params marked "arb" hold binary data (curves, wheels, HSL key) that Premiere does not let plugins read or write.
 */
(function () {
  const LC = (window.LC = window.LC || {});

  const P = {
    basicOn: 3, inputLut: 6, hdrWhite: 8, auto: 9, autoIntensity: 11,
    wb: 13, temp: 14, tint: 15, sat: 16,
    exposure: 19, contrast: 20, highlights: 21, shadows: 22, whites: 23, blacks: 24, hdrSpecular: 25,
    creativeOn: 31, look: 34, lookIntensity: 38,
    fadedFilm: 40, sharpen: 41, vibrance: 42, cSat: 43, tintWheels: 44, tintBalance: 45,
    curvesOn: 49, rgbOn: 51, hdrRange: 52, rgbCurve: 53,
    hueSatOn: 56, hueSatSel: 57, hueHueOn: 59, hueHueSel: 60, hueLumaOn: 62, hueLumaSel: 63,
    lumaSatOn: 65, lumaSatSel: 66, satSatOn: 68, satSatSel: 69,
    wheelsOn: 74, faceDetect: 76, wheelsHdrWhite: 78, wheels: 79,
    hslOn: 82, keySet: 84, keyAdd: 85, keyRemove: 86, keyRanges: 87, showMask: 88, maskMode: 89, invertMask: 90,
    denoise: 95, blur: 96, hslWheel: 99, hslTemp: 101, hslTint: 102, hslContrast: 103, hslSharpen: 104, hslSat: 105,
    vigOn: 109, vigAmount: 110, vigMidpoint: 111, vigRoundness: 112, vigFeather: 113,
  };

  /** Slider specs: label, param, min, max, default, decimals, optional coloured track. */
  const S = (label, key, min, max, def, extra) => Object.assign({ label, key, min, max, def, decimals: 1 }, extra || {});
  const SLIDERS = {
    basicColor: [S('Temperature', 'temp', -100, 100, 0, { track: 'temp' }), S('Tint', 'tint', -100, 100, 0, { track: 'tint' }), S('Saturation', 'sat', 0, 200, 100)],
    basicLight: [S('Exposure', 'exposure', -5, 5, 0, { step: 0.05 }), S('Contrast', 'contrast', -100, 100, 0), S('Highlights', 'highlights', -100, 100, 0),
      S('Shadows', 'shadows', -100, 100, 0), S('Whites', 'whites', -100, 100, 0), S('Blacks', 'blacks', -100, 100, 0)],
    creative: [S('Intensity', 'lookIntensity', 0, 200, 100)],
    creativeAdj: [S('Faded Film', 'fadedFilm', 0, 100, 0), S('Sharpen', 'sharpen', -100, 100, 0), S('Vibrance', 'vibrance', -100, 100, 0), S('Saturation', 'cSat', 0, 200, 100)],
    refine: [S('Denoise', 'denoise', 0, 100, 0), S('Blur', 'blur', 0, 100, 0)],
    hslCorr: [S('Temperature', 'hslTemp', -100, 100, 0, { track: 'temp' }), S('Tint', 'hslTint', -100, 100, 0, { track: 'tint' }), S('Contrast', 'hslContrast', -100, 100, 0),
      S('Sharpen', 'hslSharpen', -100, 100, 0), S('Saturation', 'hslSat', 0, 200, 100)],
    vignette: [S('Amount', 'vigAmount', -5, 5, 0, { step: 0.05 }), S('Midpoint', 'vigMidpoint', 0, 100, 50), S('Roundness', 'vigRoundness', -100, 100, 0), S('Feather', 'vigFeather', 0, 100, 50)],
  };

  /*
   * Input LUT (param 6) and Look (param 34) store a menu position, not a file name. Premiere 27 numbers
   * its menu: 0 None, 1 [Custom] (a file picked with Browse), 2 Browse..., 3 the separator line, then
   * the bundled files in name order from 4. Read from Effect Controls; LUTs added to Premiere's custom
   * LUT folders join that sorted list and shift the positions after them. These are the names Premiere
   * shows; when a plugin sets the number, Premiere renders a different file (see app.js).
   */
  const FIRST_FILE = 4;
  const INPUT_LUTS = [
    "ALEXA_Default_LogC2Rec709",
    "AlexaV3_K1S1_LogC2Video_DCIP3_EE",
    "AlexaV3_K1S1_LogC2Video_Rec709_EE",
    "AMIRA_Default_LogC2Rec709",
    "ARRI_Universal_DCI",
    "ARRI_Universal_HD",
    "D-21_delogC_EI0200_B1",
    "Phantom_Rec709_Gamma",
  ];
  const LOOKS = [
    "CineSpace2383sRGB6bit",
    "Fuji ETERNA 250D Fuji 3510 (by Adobe)",
    "Fuji ETERNA 250D Kodak 2395 (by Adobe)",
    "Fuji F125 Kodak 2393 (by Adobe)",
    "Fuji F125 Kodak 2395 (by Adobe)",
    "Fuji REALA 500D Kodak 2393 (by Adobe)",
    "Kodak 5205 Fuji 3510 (by Adobe)",
    "Kodak 5218 Kodak 2383 (by Adobe)",
    "Kodak 5218 Kodak 2395 (by Adobe)",
    "Monochrome Fuji ETERNA 250D Kodak 2395 (by Adobe)",
    "Monochrome Kodak 5205 Fuji 3510 (by Adobe)",
    "Monochrome Kodak 5218 Kodak 2395 (by Adobe)",
    "SL BIG",
    "SL BIG HDR",
    "SL BIG LDR",
    "SL BIG MINUS BLUE",
    "SL BLEACH HDR",
    "SL BLEACH LDR",
    "SL BLEACH NDR",
    "SL BLUE COLD",
    "SL BLUE DAY4NITE",
    "SL BLUE ICE",
    "SL BLUE INTENSE",
    "SL BLUE MOON",
    "SL BLUE STEEL",
    "SL CLEAN FUJI A HDR",
    "SL CLEAN FUJI A LDR",
    "SL CLEAN FUJI A NDR",
    "SL CLEAN FUJI B",
    "SL CLEAN FUJI B SOFT",
    "SL CLEAN FUJI C",
    "SL CLEAN KODAK A HDR",
    "SL CLEAN KODAK A LDR",
    "SL CLEAN KODAK A NDR",
    "SL CLEAN KODAK B",
    "SL CLEAN KODAK B SOFT",
    "SL CLEAN KODAK B ULTRASOFT",
    "SL CLEAN KODAK C",
    "SL CLEAN KODAK C HDR",
    "SL CLEAN STRAIGHT HDR",
    "SL CLEAN STRAIGHT LDR",
    "SL CLEAN STRAIGHT NDR",
    "SL CROSS HDR",
    "SL CROSS LDR",
    "SL CROSS NDR",
    "SL GOLD HEAT",
    "SL GOLD ORANGE",
    "SL GOLD RUSH HDR",
    "SL GOLD RUSH LDR",
    "SL GOLD TOBACCO",
    "SL GOLD WESTERN",
    "SL IRON HDR",
    "SL IRON LDR",
    "SL IRON NDR",
    "SL MATRIX BLUE",
    "SL MATRIX GREEN",
    "SL MATRIX MARS",
    "SL NEUTRAL START",
    "SL NOIR 1965",
    "SL NOIR HDR",
    "SL NOIR LDR",
    "SL NOIR NOUVELLE",
    "SL NOIR NOUVELLE RED",
    "SL NOIR RED WAVE",
    "SL NOIR TRI-X",
  ];
  /** Param value of list entry i, and the menu name of a param value. */
  const lutValue = (i) => i + FIRST_FILE;
  function lutName(names, v) {
    if (!v) return 'None';
    if (v === 1) return '[Custom]';
    return names[v - FIRST_FILE] || 'Other (' + v + ')';
  }

  const HUE_CURVES = [
    { id: 'hueSat', title: 'Hue vs Sat', on: 'hueSatOn', sel: 'hueSatSel' },
    { id: 'hueHue', title: 'Hue vs Hue', on: 'hueHueOn', sel: 'hueHueSel' },
    { id: 'hueLuma', title: 'Hue vs Luma', on: 'hueLumaOn', sel: 'hueLumaSel' },
    { id: 'lumaSat', title: 'Luma vs Sat', on: 'lumaSatOn', sel: 'lumaSatSel' },
    { id: 'satSat', title: 'Sat vs Sat', on: 'satSatOn', sel: 'satSatSel' },
  ];

  /** Defaults used by Reset (Basic Correction) and by "Reset effect". */
  const DEFAULTS = {};
  Object.keys(SLIDERS).forEach((g) => SLIDERS[g].forEach((s) => { DEFAULTS[s.key] = s.def; }));
  // No inputLut / look: a plugin cannot load or clear those files (see app.js bindLutDisplay).
  Object.assign(DEFAULTS, { tintBalance: 0, autoIntensity: 50 });

  LC.params = { P, SLIDERS, INPUT_LUTS, LOOKS, lutValue, lutName, HUE_CURVES, DEFAULTS };
})();
