// A configured language selects a fixed instruction; arbitrary input is
// never interpolated into the prefix. Raw prompts are retained in history.
const languages=Object.freeze({ru:'Russian',en:'English',zh:'Chinese',ja:'Japanese',de:'German'});
export function languagePrompt(content,lang) {
  const name=typeof lang==='string'?lang.trim().toLowerCase():'';
  return Object.hasOwn(languages,name)?'Answer in '+languages[name]+'.\n\n'+content:content;
}
