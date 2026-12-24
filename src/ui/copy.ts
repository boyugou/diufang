import { L } from '../i18n';
import { wechat } from '../wechat';
import { byHand, toast } from './toast';

/** The way there was before pages had a clipboard. It also works without https. */
function theOldWay(text: string): boolean {
  const t = Object.assign(document.createElement('textarea'), { value: text, className: 'sr', readOnly: true });
  document.body.append(t);
  t.select();
  t.setSelectionRange(0, text.length);
  const done = document.execCommand('copy');
  t.remove();
  return done;
}

async function put(text: string): Promise<boolean> {
  // In WeChat the new way may do nothing and say that all is well.
  if (wechat) return theOldWay(text);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return theOldWay(text);
  }
}

/** Copies a text and says what to do with it. Where a page may not do that, the player does it by hand. */
export async function copy(text: string, then = wechat ? L('拷好了，去聊天里粘贴就行', 'Copied. Paste it into a chat') : L('拷好了，发给朋友就行', 'Copied. Send it to a friend')) {
  if (await put(text)) toast(then);
  else byHand(text);
}
