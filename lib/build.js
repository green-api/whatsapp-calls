class h extends EventTarget {
  #t;
  #e = null;
  #a = !1;
  #s = !1;
  #i = 500;
  #r = null;
  constructor(t) {
    super(), this.#t = t, this.#o();
  }
  send(t) {
    if (this.#e?.readyState !== WebSocket.OPEN)
      throw new Error("ReconnectingSocket is not connected");
    this.#e.send(JSON.stringify(t));
  }
  /** The server refused: the socket is closed and will not reconnect until a new one is made. */
  get refused() {
    return this.#s;
  }
  close() {
    this.#a = !0, this.#r !== null && (clearTimeout(this.#r), this.#r = null), this.#e?.close(), this.#e = null;
  }
  #o() {
    const t = new WebSocket(this.#t);
    this.#e = t, t.addEventListener("open", () => {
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
      if (this.#e !== t || (this.#e = null, this.#a)) return;
      const s = e.code >= 4e3 && e.code <= 4999;
      this.#s = this.#s || s, this.dispatchEvent(
        new CustomEvent("disconnect", {
          detail: {
            reason: e.reason || "connection closed",
            code: e.code,
            permanent: s
          }
        })
      ), !s && this.#d();
    }), t.addEventListener("error", () => {
      t.close();
    });
  }
  #d() {
    const t = this.#i;
    this.#i = Math.min(this.#i * 2, 1e4), this.#r = setTimeout(() => {
      this.#r = null, this.#o();
    }, t);
  }
}
const l = /* @__PURE__ */ new Set(["inc-call", "out-call", "on-call"]);
function c(n) {
  return l.has(n);
}
class u extends EventTarget {
  #t;
  #e;
  #a = null;
  #s = null;
  #i = null;
  /** Always offered, so the camera can come and go without a new offer. */
  #r = null;
  /** The camera was on: a bridge raised again after a reconnect brings it back. */
  #o = !1;
  #d = [];
  #l = !1;
  #n = null;
  // The bridge was up when the socket dropped: on reconnect, if the call is still running
  // on the server, WebRTC has to be re-established by us.
  #c = !1;
  /** The error frame has already told the listener why the server is closing the socket. */
  #u = !1;
  constructor(t) {
    super(), this.#t = t, this.#e = new h(t.buildWsUrl("callsRtc")), this.#e.addEventListener("connect", () => this.dispatchEvent(new CustomEvent("connect"))), this.#e.addEventListener(
      "disconnect",
      (e) => this.#w(e.detail.reason, e.detail.code, e.detail.permanent)
    ), this.#e.addEventListener(
      "message",
      (e) => {
        this.#v(e.detail);
      }
    );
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
  /** Raises the WebRTC bridge for the current call; `video` sends the camera from the start. */
  startBridge(t = {}) {
    return this.#s || this.#n ? Promise.reject(new Error("Audio bridge already starting or active")) : new Promise((e, s) => {
      this.#n = { resolve: e, reject: s }, this.#p(!!t.video).catch((i) => {
        this.#n && (this.#n = null, this.#h(!1), s(i instanceof Error ? i : new Error(String(i))));
      });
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
    this.#c = !1, this.#h(!1), this.#e.close();
  }
  async #p(t) {
    const e = await this.#f(t);
    this.#i = e, this.dispatchEvent(new CustomEvent("local-stream-ready", { detail: e }));
    const s = await this.#t.get("callsGetIceServers"), i = new RTCPeerConnection({ iceServers: s });
    this.#s = i, this.#l = !1, this.#d = [];
    for (const a of e.getAudioTracks())
      i.addTrack(a, e);
    const r = e.getVideoTracks()[0];
    this.#r = i.addTransceiver(r ?? "video", {
      direction: "sendrecv",
      streams: [e]
    }), p(this.#r), this.#o = !!r, i.addEventListener("icecandidate", (a) => {
      a.candidate && this.#e.send({ type: "ice-candidate", candidate: a.candidate.toJSON() });
    }), i.addEventListener("track", (a) => {
      const d = a.streams[0] ?? new MediaStream([a.track]);
      if (a.track.kind === "video") {
        this.dispatchEvent(new CustomEvent("remote-video", { detail: d }));
        return;
      }
      this.dispatchEvent(new CustomEvent("remote-stream-ready", { detail: d }));
    });
    const o = await i.createOffer();
    await i.setLocalDescription(o), this.#e.send({ type: "offer", offer: o });
  }
  /** Microphone, plus the camera when asked; a refused camera leaves the call with sound. */
  async #f(t) {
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
    t && this.#s && this.#e.send({ type: "stop" }), this.#s?.close(), this.#s = null, this.#r = null, this.#i?.getTracks().forEach((e) => e.stop()), this.#i = null, this.#d = [], this.#l = !1;
  }
  async #v(t) {
    switch (t.type) {
      case "state":
        this.#E(t.state);
        return;
      case "answer": {
        if (!this.#s) return;
        await this.#s.setRemoteDescription(t.answer), this.#l = !0;
        for (const e of this.#d)
          await this.#s.addIceCandidate(e);
        this.#d = [], this.#n?.resolve(), this.#n = null;
        return;
      }
      case "ice-candidate":
        this.#l ? await this.#s?.addIceCandidate(t.candidate) : this.#d.push(t.candidate);
        return;
      case "error": {
        if (this.#n) {
          const e = this.#n;
          this.#n = null, this.#h(!1), e.reject(new Error(t.message));
          return;
        }
        this.#u = !0, this.dispatchEvent(new CustomEvent("error", { detail: { message: t.message } }));
        return;
      }
    }
  }
  #E(t) {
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
    this.#c && c(t.state) && !this.#s && !this.#n && (this.#c = !1, this.#g());
  }
  async #g() {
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
  #w(t, e, s) {
    const i = this.#a?.state;
    if (i && c(i)) {
      if (this.#c = this.#s !== null, this.#n) {
        const r = this.#n;
        this.#n = null, r.reject(new Error("Socket disconnected during negotiation"));
      }
      this.#h(!1), s && (this.#c = !1), this.#c || (this.#a = null, this.dispatchEvent(new CustomEvent("end-call", { detail: { reason: "connection-lost" } })));
    } else
      this.#a = null;
    s && !this.#u && this.dispatchEvent(new CustomEvent("error", { detail: { message: t } })), this.#u = !1, this.dispatchEvent(new CustomEvent("disconnect", { detail: { reason: t, code: e, permanent: s } }));
  }
}
function p(n) {
  const t = typeof RTCRtpReceiver < "u" ? RTCRtpReceiver.getCapabilities?.("video")?.codecs : void 0;
  if (!t || !n.setCodecPreferences) return;
  const e = t.filter((s) => s.mimeType.toLowerCase() === "video/h264");
  e.length && n.setCodecPreferences([...e, ...t.filter((s) => !e.includes(s))]);
}
class f extends Error {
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
class v {
  #t;
  #e;
  #a;
  constructor(t) {
    this.#t = t.idInstance, this.#e = t.apiTokenInstance, this.#a = t.apiUrl.replace(/\/+$/, "");
  }
  buildUrl(t) {
    return `${this.#a}/waInstance${this.#t}/${t}/${this.#e}`;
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
      const r = await s.text().catch(() => "");
      throw new f(t, s.status, r);
    }
    if (s.status === 204)
      return;
    const i = await s.text();
    if (i)
      return JSON.parse(i);
  }
}
function E(n) {
  return n.includes("@") ? n : `${n}@c.us`;
}
class g {
  #t;
  constructor(t) {
    this.#t = new v(t);
  }
  getCallState() {
    return this.#t.get("callsState");
  }
  getIceServers() {
    return this.#t.get("callsGetIceServers");
  }
  async dial(t, e = {}) {
    await this.#t.post("callsDial", {
      chatId: E(t),
      ...e.video ? { video: !0 } : {}
    });
  }
  async accept() {
    await this.#t.post("callsAccept");
  }
  async reject() {
    await this.#t.post("callsReject");
  }
  async hangUp() {
    await this.#t.post("callsHangUp");
  }
  /** Turns our camera on: the audio call becomes a video call. Put the camera into the bridge first (`CallsConnection.setCamera`). */
  async startVideo() {
    await this.#t.post("callsVideo", { action: "start" });
  }
  /** Accepts the peer's switch to video. */
  async acceptVideo() {
    await this.#t.post("callsVideo", { action: "accept" });
  }
  /** Turns our camera off; the sound and the peer's video go on. */
  async stopVideo() {
    await this.#t.post("callsVideo", { action: "stop" });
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
    return this.#t.post("callsAssistant", e);
  }
  connectCalls() {
    return new u(this.#t);
  }
}
export {
  u as CallsConnection,
  f as GreenApiError,
  g as GreenApiVoipClient
};
