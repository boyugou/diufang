import { friend } from '../game/friend';
import { learned, records } from '../game/store';
import { L } from '../i18n';
import { Cell, Item } from './kit';
import { go } from './route';

/** The way to the lessons, for somebody who has neither played nor learned anything here yet. */
export const Newcomer = () =>
  records.value.length || Object.keys(learned.value).length ? null : (
    <Item class="newcomer" title={L('头一回下？', 'New to this?')} sub={L('先学五分钟，就会下了', 'Five minutes and you know how to play')} end={L('学棋', 'Learn')} onClick={() => go('learn')} />
  );

/** Whether somebody has invited this player and still waits for an answer. */
export const awaited = () => !!friend.value?.note.value && !friend.value.met.value;

/** The way back from the lessons to the invitation, if there is one. */
export const Invitation = () => (awaited() ? <Cell onClick={() => go('online')}>{L('看请帖', 'Invitation')}</Cell> : null);
