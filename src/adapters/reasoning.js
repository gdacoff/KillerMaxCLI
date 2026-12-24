export const REASONING_LEVELS = ['none','minimal','low','medium','high','xhigh','max','ultra','persistent'];
export function isReasoningLevel(value){return REASONING_LEVELS.includes(value);}
export function normalizeReasoningMeta(entry){
  const reported=Array.isArray(entry?.supportedReasoningEfforts)?entry.supportedReasoningEfforts:[];
  const levels=REASONING_LEVELS.filter(x=>reported.some(r=>r?.reasoningEffort===x));
  return levels.length?{levels,default:levels.includes(entry.defaultReasoningEffort)?entry.defaultReasoningEffort:null}:null;
}
export function normalizeNativeEffort(value){return isReasoningLevel(value)?value:null;}
