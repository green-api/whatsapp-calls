class f extends EventTarget {
  #e;
  #t = null;
  #a = !1;
  #s = !1;
  #i = 500;
  #r = null;
  constructor(t) {
    super(), this.#e = t, this.#o();
  }
  send(t) {
    if (this.#t?.readyState !== WebSocket.OPEN)
      throw new Error("ReconnectingSocket is not connected");
    this.#t.send(JSON.stringify(t));
  }
  get open() {
    return this.#t?.readyState === WebSocket.OPEN;
  }
  /** The server refused: the socket is closed and will not reconnect until a new one is made. */
  get refused() {
    return this.#s;
  }
  close() {
    this.#a = !0, this.#r !== null && (clearTimeout(this.#r), this.#r = null), this.#t?.close(), this.#t = null;
  }
  #o() {
    const t = new WebSocket(this.#e);
    this.#t = t, t.addEventListener("open", () => {
      this.#i = 500, this.dispatchEvent(new CustomEvent("connect"));
    }), t.addEventListener("message", (e) => {
      let s;
      try {
        s = JSON.parse(e.data);
      } catch {
        return;
      }
      this.dispatchEvent(new CustomEvent("message", { detail: s }));
    }), t.addEventListener("close", (e) => {
      if (this.#t !== t || (this.#t = null, this.#a)) return;
      const s = e.code >= 4e3 && e.code <= 4999;
      this.#s = this.#s || s, this.dispatchEvent(
        new CustomEvent("disconnect", {
          detail: {
            reason: e.reason || "connection closed",
            code: e.code,
            permanent: s
          }
        })
      ), !s && this.#l();
    }), t.addEventListener("error", () => {
      t.close();
    });
  }
  #l() {
    const t = this.#i;
    this.#i = Math.min(this.#i * 2, 1e4), this.#r = setTimeout(() => {
      this.#r = null, this.#o();
    }, t);
  }
}
const p = 4409, v = /* @__PURE__ */ new Set([
  "call is held by another operator",
  "call is taken by another operator"
]), E = 1e4, w = /* @__PURE__ */ new Set(["inc-call", "out-call", "on-call"]);
function c(a) {
  return w.has(a);
}
class g extends EventTarget {
  #e;
  #t;
  #a = null;
  #s = null;
  #i = null;
  /** Always offered, so the camera can come and go without a new offer. */
  #r = null;
  /** The camera was on: a bridge raised again after a reconnect brings it back. */
  #o = !1;
  #l = [];
  #d = !1;
  #n = null;
  // The bridge was up when the socket dropped: on reconnect, if the call is still running
  // on the server, WebRTC has to be re-established by us.
  #c = !1;
  /** The error frame has already told the listener why the server is closing the socket. */
  #f = !1;
  /** The leg went to another operator; said once, after that the connection is done. */
  #p = !1;
  #u;
  constructor(t, e) {
    super(), this.#e = t, this.#u = e;
    const s = t.buildWsUrl("callsRtc");
    this.#t = new f(
      e === void 0 ? s : `${s}?callId=${encodeURIComponent(e)}`
    ), this.#t.addEventListener("connect", () => this.dispatchEvent(new CustomEvent("connect"))), this.#t.addEventListener(
      "disconnect",
      (i) => this.#y(i.detail.reason, i.detail.code, i.detail.permanent)
    ), this.#t.addEventListener(
      "message",
      (i) => {
        this.#g(i.detail);
      }
    );
  }
  /** The call this connection is bound to; undefined for the instance's main call. */
  get callId() {
    return this.#u;
  }
  get state() {
    return this.#a;
  }
  /** Whether a WebRTC bridge is up right now (not merely an active call on the server). */
  get hasAudioBridge() {
    return this.#s !== null;
  }
  /** Whether our camera is being sent right now. */
  get cameraOn() {
    return !!this.#r?.sender.track;
  }
  startAudioBridge() {
    return this.startBridge();
  }
  /**
   * Raises the WebRTC bridge for the current call; `video` sends the camera from the start,
   * `force` takes the call's sound from another operator.
   */
  startBridge(t = {}) {
    return this.#s || this.#n ? Promise.reject(new Error("Audio bridge already starting or active")) : new Promise((e, s) => {
      this.#n = { resolve: e, reject: s }, this.#E(!!t.video, !!t.force).catch(
        (i) => {
          this.#n && (this.#n = null, this.#h(!1), s(i instanceof Error ? i : new Error(String(i))));
        }
      );
    });
  }
  /**
   * Turns our camera on or off in the running bridge, without renegotiating: the video
   * transceiver is always there, the camera only fills its sender. Off stops the camera, so
   * its light goes out. Telling the server is the caller's job (`startVideo` / `stopVideo`).
   */
  async setCamera(t) {
    const e = this.#r?.sender;
    if (!e || !this.#i)
      throw new Error("No bridge to put the camera on");
    this.#o = t;
    const s = this.#i.getVideoTracks()[0];
    if (!t) {
      await e.replaceTrack(null), s && (s.stop(), this.#i.removeTrack(s));
      return;
    }
    if (s) {
      await e.replaceTrack(s);
      return;
    }
    const i = (await navigator.mediaDevices.getUserMedia({ video: !0 })).getVideoTracks()[0];
    this.#i.addTrack(i), await e.replaceTrack(i), this.dispatchEvent(new CustomEvent("local-stream-ready", { detail: this.#i }));
  }
  async stopAudioBridge() {
    this.#c = !1, this.#h(!0);
  }
  close() {
    this.#c = !1;
    const t = this.#n;
    this.#n = null, this.#h(!1), t?.reject(new Error("Connection closed")), this.#t.close();
  }
  async #E(t, e = !1) {
    const s = await this.#w(t);
    this.#i = s, this.dispatchEvent(new CustomEvent("local-stream-ready", { detail: s }));
    const i = await this.#e.get("callsGetIceServers"), n = new RTCPeerConnection({ iceServers: i });
    this.#s = n, this.#d = !1, this.#l = [];
    for (const r of s.getAudioTracks())
      n.addTrack(r, s);
    const o = s.getVideoTracks()[0];
    this.#r = n.addTransceiver(o ?? "video", {
      direction: "sendrecv",
      streams: [s]
    }), m(this.#r), this.#o = !!o, n.addEventListener("icecandidate", (r) => {
      r.candidate && this.#t.send({ type: "ice-candidate", candidate: r.candidate.toJSON() });
    }), n.addEventListener("track", (r) => {
      const d = r.streams[0] ?? new MediaStream([r.track]);
      if (r.track.kind === "video") {
        this.dispatchEvent(new CustomEvent("remote-video", { detail: d }));
        return;
      }
      this.dispatchEvent(new CustomEvent("remote-stream-ready", { detail: d }));
    });
    const h = await n.createOffer();
    await n.setLocalDescription(h), await this.#S(), this.#t.send(e ? { type: "offer", offer: h, force: !0 } : { type: "offer", offer: h });
  }
  /** Microphone, plus the camera when asked; a refused camera leaves the call with sound. */
  async #w(t) {
    if (!t) return navigator.mediaDevices.getUserMedia({ audio: !0 });
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: !0, video: !0 });
    } catch (e) {
      return this.dispatchEvent(
        new CustomEvent("camera-unavailable", {
          detail: { message: e instanceof Error ? e.message : String(e) }
        })
      ), navigator.mediaDevices.getUserMedia({ audio: !0 });
    }
  }
  #h(t) {
    t && this.#s && this.#t.send({ type: "stop" }), this.#s?.close(), this.#s = null, this.#r = null, this.#i?.getTracks().forEach((e) => e.stop()), this.#i = null, this.#l = [], this.#d = !1;
  }
  async #g(t) {
    switch (t.type) {
      case "state":
        this.#m(t.state);
        return;
      case "answer": {
        if (!this.#s) return;
        await this.#s.setRemoteDescription(t.answer), this.#d = !0;
        for (const e of this.#l)
          await this.#s.addIceCandidate(e);
        this.#l = [], this.#n?.resolve(), this.#n = null;
        return;
      }
      case "ice-candidate":
        this.#d ? await this.#s?.addIceCandidate(t.candidate) : this.#l.push(t.candidate);
        return;
      case "error": {
        if (v.has(t.message)) {
          if (this.#u !== void 0) {
            this.#v(t.message);
            return;
          }
          this.#n || this.#h(!1);
        }
        if (this.#n) {
          const e = this.#n;
          this.#n = null, this.#h(!1), e.reject(new Error(t.message));
          return;
        }
        this.#f = !0, this.dispatchEvent(new CustomEvent("error", { detail: { message: t.message } }));
        return;
      }
    }
  }
  #m(t) {
    const e = this.#a?.state;
    if (this.#a = t, this.dispatchEvent(new CustomEvent("state", { detail: t })), t.state === "inc-call" && e !== "inc-call" && t.info) {
      this.dispatchEvent(new CustomEvent("incoming-call", { detail: t.info }));
      return;
    }
    if (e && c(e) && !c(t.state)) {
      this.#c = !1, this.#o = !1, this.#h(!0), this.dispatchEvent(
        new CustomEvent("end-call", {
          detail: t.reason ? { reason: "call-ended", cause: t.reason } : { reason: "call-ended" }
        })
      );
      return;
    }
    this.#c && c(t.state) && !this.#s && !this.#n && (this.#c = !1, this.#C());
  }
  async #C() {
    try {
      await this.startBridge({ video: this.#o });
    } catch (t) {
      this.dispatchEvent(
        new CustomEvent("error", {
          detail: { message: t instanceof Error ? t.message : String(t) }
        })
      );
    }
  }
  /** A fresh socket may still be opening when the offer is ready. */
  #S() {
    return this.#t.open ? Promise.resolve() : new Promise((t, e) => {
      const s = setTimeout(() => {
        this.#t.removeEventListener("connect", i), e(new Error("The calls socket did not open"));
      }, E), i = () => {
        clearTimeout(s), t();
      };
      this.#t.addEventListener("connect", i, { once: !0 });
    });
  }
  #v(t) {
    if (this.#p) return;
    this.#p = !0, this.#c = !1, this.#o = !1;
    const e = this.#n;
    this.#n = null, this.#h(!1), this.#a = null, this.#t.close(), this.dispatchEvent(new CustomEvent("taken", { detail: { callId: this.#u } })), e?.reject(new Error(t));
  }
  #y(t, e, s) {
    if (e === p) {
      this.#v(t || "call is taken by another operator");
      return;
    }
    const i = this.#a?.state;
    if (i && c(i)) {
      if (this.#c = this.#s !== null, this.#n) {
        const n = this.#n;
        this.#n = null, n.reject(new Error("Socket disconnected during negotiation"));
      }
      this.#h(!1), s && (this.#c = !1), this.#c || (this.#a = null, this.dispatchEvent(new CustomEvent("end-call", { detail: { reason: "connection-lost" } })));
    } else
      this.#a = null;
    s && !this.#f && this.dispatchEvent(new CustomEvent("error", { detail: { message: t } })), this.#f = !1, this.dispatchEvent(new CustomEvent("disconnect", { detail: { reason: t, code: e, permanent: s } }));
  }
}
function m(a) {
  const t = typeof RTCRtpReceiver < "u" ? RTCRtpReceiver.getCapabilities?.("video")?.codecs : void 0;
  if (!t || !a.setCodecPreferences) return;
  const e = t.filter((s) => s.mimeType.toLowerCase() === "video/h264");
  e.length && a.setCodecPreferences([...e, ...t.filter((s) => !e.includes(s))]);
}
class u extends Error {
  constructor(t, e, s) {
    super(`${t} failed: ${e} ${s}`), this.method = t, this.status = e, this.body = s, this.name = "GreenApiError";
  }
  method;
  status;
  body;
  /** The `message` of the server's JSON answer, or the answer itself when it is not JSON. */
  get reason() {
    try {
      const t = JSON.parse(this.body).message;
      if (typeof t == "string") return t;
    } catch {
    }
    return this.body;
  }
}
class C extends EventTarget {
  #e;
  #t;
  #a = [];
  #s = !0;
  #i = null;
  constructor(t, e) {
    super(), this.#e = t, this.#t = e, this.#r();
  }
  get calls() {
    return this.#a;
  }
  get running() {
    return this.#s;
  }
  stop() {
    this.#s = !1, this.#i && clearTimeout(this.#i), this.#i = null;
  }
  async #r() {
    try {
      const t = await this.#e();
      if (!this.#s) return;
      this.#o(t);
    } catch (t) {
      if (!this.#s) return;
      const e = t instanceof u && t.status === 403;
      if (e && this.stop(), this.dispatchEvent(new CustomEvent("error", { detail: { error: t, stopped: e } })), e) return;
    }
    this.#i = setTimeout(() => {
      this.#r();
    }, this.#t);
  }
  #o(t) {
    const e = new Map(this.#a.map((n) => [n.callId, JSON.stringify(n)])), s = new Set(t.map((n) => n.callId));
    let i = e.size !== t.length;
    this.#a = t;
    for (const n of t) {
      const o = e.get(n.callId);
      o === void 0 ? (i = !0, this.dispatchEvent(new CustomEvent("added", { detail: { call: n } }))) : o !== JSON.stringify(n) && (i = !0, this.dispatchEvent(new CustomEvent("updated", { detail: { call: n } })));
    }
    for (const n of e.keys())
      s.has(n) || (i = !0, this.dispatchEvent(new CustomEvent("ended", { detail: { callId: n } })));
    i && this.dispatchEvent(new CustomEvent("change", { detail: { calls: t } }));
  }
}
class S {
  #e;
  #t;
  #a;
  constructor(t) {
    this.#e = t.idInstance, this.#t = t.apiTokenInstance, this.#a = t.apiUrl.replace(/\/+$/, "");
  }
  buildUrl(t) {
    return `${this.#a}/waInstance${this.#e}/${t}/${this.#t}`;
  }
  buildWsUrl(t) {
    return this.buildUrl(t).replace(/^http/, "ws");
  }
  get(t) {
    return this.#s(t, { method: "GET" });
  }
  post(t, e) {
    return this.#s(t, {
      method: "POST",
      headers: e !== void 0 ? { "Content-Type": "application/json" } : void 0,
      body: e !== void 0 ? JSON.stringify(e) : void 0
    });
  }
  async #s(t, e) {
    const s = await fetch(this.buildUrl(t), e);
    if (!s.ok) {
      const n = await s.text().catch(() => "");
      throw new u(t, s.status, n);
    }
    if (s.status === 204)
      return;
    const i = await s.text();
    if (i)
      return JSON.parse(i);
  }
}
function l(a, t) {
  return t === void 0 ? a : { ...a, callId: t };
}
function y(a) {
  return a.includes("@") ? a : `${a}@c.us`;
}
class T {
  #e;
  constructor(t) {
    this.#e = new S(t);
  }
  getCallState() {
    return this.#e.get("callsState");
  }
  /** The instance's calls right now; empty when it is idle. */
  async listCalls() {
    return (await this.getCallState()).calls ?? [];
  }
  getIceServers() {
    return this.#e.get("callsGetIceServers");
  }
  async dial(t, e = {}) {
    await this.#e.post("callsDial", {
      chatId: y(t),
      ...e.video ? { video: !0 } : {}
    });
  }
  async accept(t) {
    await this.#e.post("callsAccept", t === void 0 ? void 0 : { callId: t });
  }
  async reject(t) {
    await this.#e.post("callsReject", t === void 0 ? void 0 : { callId: t });
  }
  async hangUp(t) {
    await this.#e.post("callsHangUp", t === void 0 ? void 0 : { callId: t });
  }
  /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
  async startVideo(t) {
    await this.#e.post("callsVideo", l({ action: "start" }, t));
  }
  /** Accepts the peer's switch to video. */
  async acceptVideo(t) {
    await this.#e.post("callsVideo", l({ action: "accept" }, t));
  }
  /** Turns our camera off; the sound and the peer's video go on. */
  async stopVideo(t) {
    await this.#e.post("callsVideo", l({ action: "stop" }, t));
  }
  /**
   * Hands the current call to the voice assistant. A ringing call is answered by the
   * assistant. Close the browser bridge first (`stopAudioBridge`): while the browser holds the
   * call's sound the server refuses with 409.
   */
  assistant(t = {}) {
    const e = Object.fromEntries(
      Object.entries(t).filter(([, s]) => typeof s == "string" && s !== "")
    );
    return this.#e.post("callsAssistant", e);
  }
  /** Polls `callsState` every `intervalMs` (1000 by default) and says which calls came, changed and ended. */
  watchCalls(t = {}) {
    return new C(() => this.listCalls(), t.intervalMs ?? 1e3);
  }
  /** The calls socket: of the instance's main call, or of one call when `callId` is given. */
  connectCalls(t = {}) {
    return new g(this.#e, t.callId);
  }
}
export {
  g as CallsConnection,
  C as CallsWatcher,
  u as GreenApiError,
  T as GreenApiVoipClient
};
