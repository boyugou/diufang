import type { Text } from '../i18n';

/** Everything that can keep two players apart, and what each of them can do about it. */
export const TROUBLES = {
  unsupported: {
    zh: '这个浏览器不能直接联机。换新版的 Chrome、Edge、Firefox 或 Safari 再试。',
    en: 'This browser cannot reach another device directly. Try a recent Chrome, Edge, Firefox or Safari.',
  },
  offline: {
    zh: '没找到可用的网络。先连上 Wi-Fi，再来一次。',
    en: 'No usable network found. Join a Wi-Fi network and try again.',
  },
  hidden: {
    zh: '公共服务器没有回音，不知道你在网上的地址，别处的人寻不见你。换个网再试，比如把手机流量换成 Wi-Fi。',
    en: 'The public servers did not answer. Without your address on the internet, nobody on another network can find you. Try another network, for example Wi-Fi instead of mobile data.',
  },
  damaged: {
    zh: '这张帖子不完整，或者被改动过。请对方再发一次。',
    en: 'This code is incomplete or was changed on the way. Ask for it again.',
  },
  newer: {
    zh: '这张帖子来自新版的丢方。先更新，再打开它。',
    en: 'This code comes from a newer Diufang. Update yours, then open it.',
  },
  needsReply: {
    zh: '这是请帖，这里要的是对方的回帖。',
    en: 'This is an invitation. What belongs here is the reply to yours.',
  },
  needsInvite: {
    zh: '这是回帖，要交给发请帖的那一方。',
    en: 'This is a reply. It goes to the player who sent the invitation.',
  },
  stale: {
    zh: '这张回帖答的是先头那张请帖，那张不算数了。把现在这张发给他，叫他再回一张。',
    en: 'This reply answers an earlier invitation, which no longer counts. Send them the one you have now and ask for a new reply.',
  },
  expired: {
    zh: '等得太久，帖子失效了。重新做一张就行。',
    en: 'This code waited too long and no longer works. Make a new one.',
  },
  elsewhere: {
    zh: '写请帖的不是这一页。把回帖拷上，粘到那一页上。那一页要是关了，就在那个浏览器里再点“远处的人”，请帖多半还在。',
    en: 'This is not the page that sent the invitation. Copy the reply and paste it there. If that page was closed, choose “A friend far away” again in the same browser: the invitation is usually still there.',
  },
  moved: {
    zh: '这盘棋挪到另一页去了。',
    en: 'This game has moved to another page.',
  },
  there: {
    zh: '这张帖子已经在另一页上开了。回那边去，要不就挪到这搭来。',
    en: 'This code is already in use on another page. Go back to it, or go on here.',
  },
  busy: {
    zh: '你正跟人下着一盘。下完了，再打开这张请帖。',
    en: 'You are in the middle of a game with somebody. Finish it, and then open this invitation again.',
  },
  used: {
    zh: '这张帖子用过了，那盘棋也散了。想再下，另写一张请帖。',
    en: 'This code has been used, and its game is gone. To play again, write a new invitation.',
  },
  unreachable: {
    zh: '还没找到对方。两边要连同一个 Wi-Fi，打开这一页，别锁屏。还不行，试试一个手机开热点，另一个连上。',
    en: 'Still looking for the other device. Both need the same Wi-Fi, this page open, and the screen on. If that does not help, try the hotspot of one of the phones.',
  },
  apart: {
    zh: '还没找到对方。两边都得开着这一页。先重新请一回。还不行，就是网不让这么连，换个网再试，比如把手机流量换成 Wi-Fi。',
    en: 'Still looking for the other device. Both of you have to keep this page open. Invite again first. If that does not help, the network may not allow this. Try another one, for example Wi-Fi instead of mobile data.',
  },
  silent: {
    zh: '对方没有回音，正在重新找。',
    en: 'No answer from the other side. Looking for them again.',
  },
  gone: {
    zh: '对方的页面关掉了。等他重新打开，棋还在这搭。',
    en: 'The page on the other side was closed. The game stays here until they open it again.',
  },
  left: {
    zh: '对方离开了。',
    en: 'The other player has left.',
  },
  mismatch: {
    zh: '两边的棋对不上，这一盘没法接着下。请都更新到最新版。',
    en: 'The two boards disagree and this game cannot go on. Update Diufang on both sides.',
  },
  theyMustUpdate: {
    zh: '对方的丢方版本太旧，请他先更新。',
    en: 'The other player has an older Diufang and needs to update.',
  },
  weMustUpdate: {
    zh: '你的丢方版本太旧，请先更新。',
    en: 'Your Diufang is older than theirs. Update to play together.',
  },
} satisfies Record<string, Text>;

export type Trouble = keyof typeof TROUBLES;

export class LinkError extends Error {
  constructor(readonly trouble: Trouble) {
    super(TROUBLES[trouble].en);
  }
}
