import { candidate, readSdp, rename, writeSdp, type Name, type Peer, type Route } from './sdp';

const STUN = ['stun:stun.miwifi.com:3478', 'stun:stun.cloudflare.com:3478'];

/** Milliseconds: gathering stops this long after the first address that will do, or after this long without one. */
const ENOUGH = 1500;
const PATIENCE = 5000;
const CALL_AGAIN = 4000;

// Reserved for documentation, so no one is there.
const nowhere: Route = { address: '192.0.2.1', port: 9, outer: false };

export const canLink = () => typeof RTCPeerConnection === 'function';

/** One WebRTC connection with one reliable, ordered text channel. It lives once: open, then dead. */
export class Wire {
  onOpen = () => {};
  onText: (text: string) => void = () => {};
  onDead = () => {};

  private pc: RTCPeerConnection;
  private channel: RTCDataChannel;
  private offered = Promise.resolve();
  private calling?: ReturnType<typeof setInterval>;

  constructor(
    private stun: boolean,
    certificate: RTCCertificate,
  ) {
    this.pc = new RTCPeerConnection({ iceServers: stun ? [{ urls: STUN }] : [], certificates: [certificate] });
    // Agreed on beforehand, so that either side can make it before they have met.
    this.channel = this.pc.createDataChannel('diufang', { negotiated: true, id: 0 });
    this.channel.onopen = () => {
      clearInterval(this.calling);
      this.onOpen();
    };
    this.channel.onmessage = (e) => {
      if (typeof e.data === 'string') this.onText(e.data);
    };
    this.channel.onclose = () => {
      const tell = this.onDead;
      this.close();
      tell();
    };
  }

  /** Makes the first step. `as` takes up the name of an earlier connection that is no more. */
  offer(as?: Name): Promise<void> {
    const make = async () => this.pc.setLocalDescription(as && { type: 'offer', sdp: rename((await this.pc.createOffer()).sdp!, as) });
    return (this.offered = make());
  }

  /** Answers someone's offer, and starts looking for them at once. `first` opens the encryption. */
  async answer(offer: Peer, first: boolean, as?: Name) {
    // Older Chromium takes no offer that has already chosen its part in the encryption. So the answer chooses.
    await this.pc.setRemoteDescription({ type: 'offer', sdp: writeSdp(offer, 'actpass') });
    const sdp = (await this.pc.createAnswer()).sdp!.replace(/^a=setup:.*$/m, `a=setup:${first ? 'active' : 'passive'}`);
    await this.pc.setLocalDescription({ type: 'answer', sdp: as ? rename(sdp, as) : sdp });
    this.call(offer);
  }

  /**
   * Takes someone for the one who answers this side's offer, and starts looking for them. Two
   * offers can meet this way as well. Both sides then want to lead, which is settled by lot
   * once they have found each other. It has to be avoided if only one knows where the other
   * is: Firefox does not give way when it is told to, and calls in vain for ever.
   */
  async accept(answer: Peer, first: boolean) {
    await this.offered;
    await this.pc.setRemoteDescription({ type: 'answer', sdp: writeSdp(answer, first ? 'passive' : 'active') });
    this.call(answer);
  }

  /** It has reached the other side already, though that may not know it yet. */
  get found() {
    return /connected|completed/.test(this.pc.iceConnectionState);
  }

  /** How the other side can find this one. */
  async describe(): Promise<Peer> {
    await this.gathered();
    return readSdp(this.pc.localDescription!.sdp);
  }

  send(text: string) {
    if (this.channel.readyState === 'open') this.channel.send(text);
  }

  close() {
    this.deafen();
    clearInterval(this.calling);
    this.pc.close();
  }

  /** Listens no more, but lets what was sent last still get through. */
  retire() {
    this.deafen();
    setTimeout(() => this.close(), 3000);
  }

  private deafen() {
    this.onOpen = this.onText = this.onDead = () => {};
  }

  /**
   * Browsers stop looking after 5 to 15 seconds, Firefox for good, while a reply carried by
   * hand takes minutes. News of another route starts them again. So the known routes are
   * announced as new ones, which also repeats lookups of hidden names that went unanswered,
   * with one more that leads nowhere, because Firefox sees through the repeats.
   */
  call(peer: Peer) {
    let again = 0;
    const announce = () => {
      again++;
      for (const [rank, r] of [...peer.routes, { ...nowhere, port: again }].entries()) {
        this.pc.addIceCandidate({ candidate: candidate(r, rank, again), sdpMid: '0' }).catch(() => {});
      }
    };
    clearInterval(this.calling);
    this.calling = setInterval(announce, CALL_AGAIN);
    announce();
  }

  private gathered(): Promise<void> {
    return new Promise((done) => {
      const check = () => this.pc.iceGatheringState === 'complete' && done();
      this.pc.onicegatheringstatechange = check;
      // Some browsers look no further as soon as they have found the other side.
      this.pc.oniceconnectionstatechange = () => this.found && setTimeout(done, ENOUGH);
      // Safari sometimes hangs on the last address. One is nearly always enough: the one that a server saw, if it was asked.
      const found = this.stun ? / typ srflx/ : / typ /;
      this.pc.onicecandidate = (e) => found.test(e.candidate?.candidate ?? '') && setTimeout(done, ENOUGH);
      setTimeout(done, PATIENCE);
      check();
    });
  }
}
