'use strict';
// English and German texts. The English text is the key; a text without a translation shows in English (a test finds it).
// Used by the program (require) and by the page (script tag, after de.js).
((root) => {
  const de = typeof module === 'object' ? require('./de') : root.BXXF_DE;
  const translate = (language, text, values = {}) => {
    const found = language === 'de' && Object.hasOwn(de, text) ? de[text] : String(text);
    return found.replace(/\{(\w+)\}/g, (all, name) => (values && values[name] !== undefined ? translate(language, String(values[name])) : all));
  };
  if (typeof module === 'object') module.exports = { translate, de };
  else root.BXXF_I18N = { translate };
})(globalThis);
