/**
 * Whether a message says yes to something the reply before it asked ("it would have to be painted again: shall I?").
 * Only a clear yes counts: anything else (a no, a doubt, another request, a yes with a "but not" in it) is no consent,
 * and whatever needed it is asked again. Words people answer with, in English and a few other languages.
 */
const YES = /(?:^|[^\p{L}])(yes|yeah|yea|yep|yup|sure|ok|okay|k|please do|go ahead|go for it|do it|do that|do so|fine|alright|all right|agreed|absolutely|definitely|of course|why not|sounds good|repaint(?: it)?|paint it(?: again)?|paint (?:it )?again|regenerate(?: it)?|redo it|make it again|sí|si|claro|vale|oui|d'accord|ja|klar|gerne|sì|certo|sim|da)(?:$|[^\p{L}])/iu;
const NO = /(?:^|[^\p{L}])(no|nope|nah|not|don'?t|do not|never|stop|cancel|wait|hold on|leave it|keep it|rather not|instead|nein|non|nicht|nee)(?:$|[^\p{L}])/iu;

export const saysYes = (text: string): boolean => {
  const t = text.trim().slice(0, 400);
  return YES.test(t) && !NO.test(t);
};
