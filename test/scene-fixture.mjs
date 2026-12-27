import {consider} from './adapters/identify.mjs';
import {parseIdea,contextFor} from './core/curiosity.mjs';
const context=contextFor(['Häng här med mig en stund.'],[['intresse','Testpersonen gillar filmmusik och att öva på gehör.']]);
const reply=await consider(keyboard(7.5),context,AbortSignal.timeout(17000));
const idea=parseIdea(reply,context);
console.log('spontaneous reaction to a synthetic scene',idea?.act||'pass',idea?.idea||'');
