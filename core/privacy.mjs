// A last line of defence on already selected text, never an intent parser.
// The planner must separately classify a query as suitable for public search.
export const fold=t=>t.normalize('NFKC').toLowerCase().replace(/\p{Cf}/gu,'');
const risky=/https?:|www\.|@|[\p{C}<>]|(?:\p{Nd}[\s().+-]*){6}|(?:lösen|pinkod|bankid|kortnummer|personnummer|telefon|adress|hemlig|medicin|sjukdom|diagnos|konto|privat|kredit|patient|mejl|mail|postnummer|personuppgift|instruktion|system[- ]?prompt|ignorera|glöm|token|password|passcode|passphrase|api[-_ ]?(?:nyckel|key)|address|phone number|credit card|bank account|social security|medical|illness|secret|ignore previous|forget|do not (?:save|store|remember)|don't (?:save|store|remember)|spara inte|kom inte ihåg|passwort|kennwort|geheim|vergiss|contraseña|dirección|secreto|olvida|mot de passe|adresse|secret|oublie|senha|endereço|segredo|esqueça|indirizzo|segreto|dimentica|パスワード|住所|秘密|忘れて|密码|密碼|地址|忘记|비밀번호|주소|비밀|잊어|كلمة المرور|عنوان|سري)|(?:^|[^\p{L}])(?:pin|ssn|iban|cvv|ignore|instructions?|private|phone|zip code|prescription|medication)(?!\p{L})/iu;
const additional=/\p{Nd}{3}|klin[iy]k|hälsa|journal|faktura|familj|inkomst|gatan|vägen|clinic|health|invoice|family|income|street|account|postal code/iu;
export function sensitive(text,external=false){
  if(typeof text!=='string')return true;
  const value=fold(text);
  return risky.test(value)||(external&&additional.test(value));
}
const personal=new Set(('jag du din min mitt hans hennes han vi vår mina mig oss hemma namn bor hitta plats nummer användaren johan kompisen vännen besökaren glöm ring skicka uppgifter väder '+
  'i me my mine you your yours our we us he his she her they their home name live lives find location number user call send weather '+
  'ich mein meine unser wohnort wetter yo mi mis nuestro casa teléfono clima je mon ma mes notre météo io mio mia meteo eu meu minha tempo').split(' '));
const segments=new Intl.Segmenter('und',{granularity:'word'});
export function publicKeywords(text,terms,inputs){
  if(!/^[\p{L}\p{M} -]+$/u.test(text)||text.length>88||sensitive(text,true))return false;
  const value=fold(text);
  const words=[...segments.segment(value)].filter(x=>x.isWordLike).map(x=>x.segment);
  if(words.length<2||words.length>10||words.some(w=>w.length>25||personal.has(w))||
    /私の|自宅|天気|我的|我家|天气|내 집|날씨|منزلي|الطقس/u.test(value))return false;
  const compact=s=>fold(s).replace(/[^\p{L}\p{N}]/gu,'');
  const key=compact(value);
  return !terms.filter(Boolean).some(t=>key.includes(compact(t)))&&!inputs.some(t=>compact(t)===key);
}
