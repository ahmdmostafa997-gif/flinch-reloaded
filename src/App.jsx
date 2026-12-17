import React, { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { Video, VideoOff, SkipForward, Flag, ShieldCheck, Globe2, Users, MessageCircle, Camera } from "lucide-react";

const SERVER_URL = import.meta.env.VITE_SIGNALING_URL || window.location.origin;
const countries = [{ value:"any", label:"أي دولة" },{value:"EG",label:"مصر"},{value:"SA",label:"السعودية"},{value:"AE",label:"الإمارات"},{value:"US",label:"أمريكا"},{value:"GB",label:"بريطانيا"}];

export default function App() {
  const [accepted, setAccepted] = useState(false);
  const [gender, setGender] = useState("unspecified");
  const [preference, setPreference] = useState("any");
  const [country, setCountry] = useState("any");
  const [status, setStatus] = useState("جاهز للتعارف؟");
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [chat, setChat] = useState([]);
  const [message, setMessage] = useState("");
  const socketRef = useRef(null);
  const pcRef = useRef(null);
  const localRef = useRef(null);
  const remoteRef = useRef(null);
  const localStream = useRef(null);

  useEffect(() => {
    const socket = io(SERVER_URL, { autoConnect: false, transports: ["websocket", "polling"] });
    socketRef.current = socket;
    socket.on("waiting", () => setStatus("بندورلك على حد..."));
    socket.on("matched", async ({ initiator }) => {
      setStatus("اتصلنا! جهّز الكاميرا");
      setConnected(true); setBusy(false);
      await startPeer(initiator);
    });
    socket.on("signal", async data => {
      if (!pcRef.current) await startPeer(false);
      const pc = pcRef.current;
      try {
        if (data.description) {
          await pc.setRemoteDescription(data.description);
          if (data.description.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socket.emit("signal", { description: pc.localDescription });
          }
        } else if (data.candidate) await pc.addIceCandidate(data.candidate);
      } catch (e) { console.error(e); setStatus("تعذر إنشاء الاتصال. جرّب شخصاً آخر."); }
    });
    socket.on("peer-left", () => cleanupPeer("الشخص الآخر خرج. اضغط التالي."));
    socket.on("peer-reported", () => cleanupPeer("تم إنهاء الاتصال بعد بلاغ."));
    return () => { cleanupPeer(); socket.disconnect(); };
  }, []);

  async function startPeer(initiator) {
    if (pcRef.current) return;
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    pcRef.current = pc;
    pc.onicecandidate = e => { if (e.candidate) socketRef.current?.emit("signal", { candidate: e.candidate }); };
    pc.ontrack = e => { if (remoteRef.current) remoteRef.current.srcObject = e.streams[0]; };
    if (localStream.current) localStream.current.getTracks().forEach(t => pc.addTrack(t, localStream.current));
    if (initiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socketRef.current?.emit("signal", { description: pc.localDescription });
    }
  }
  function cleanupPeer(nextStatus) {
    if (pcRef.current) { pcRef.current.close(); pcRef.current = null; }
    if (remoteRef.current) remoteRef.current.srcObject = null;
    setConnected(false);
    if (nextStatus) setStatus(nextStatus);
  }
  async function enableCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStream.current = stream;
      if (localRef.current) localRef.current.srcObject = stream;
      setCameraOn(true);
      if (pcRef.current) stream.getTracks().forEach(t => pcRef.current.addTrack(t, stream));
    } catch { setStatus("اسمح باستخدام الكاميرا والميكروفون من إعدادات الجهاز."); }
  }
  function find() {
    if (!accepted) { setStatus("لازم توافق على شروط الاستخدام أولاً."); return; }
    if (!socketRef.current.connected) socketRef.current.connect();
    cleanupPeer();
    setBusy(true); setConnected(false); setStatus("بندورلك على شخص...");
    socketRef.current.emit("find", { gender, genderPreference: preference, country });
  }
  function skip() {
    socketRef.current?.emit("skip");
    cleanupPeer("انتهت المحادثة. اضغط ابدأ للبحث عن شخص جديد.");
    setBusy(false);
  }
  function report() {
    if (window.confirm("هل تريد الإبلاغ عن هذا المستخدم وإنهاء المحادثة؟")) {
      socketRef.current?.emit("report"); cleanupPeer("تم إرسال البلاغ وإنهاء المحادثة.");
    }
  }
  function sendMessage(e) {
    e.preventDefault();
    if (!message.trim()) return;
    setChat(v => [...v, { text: message.trim(), mine: true }]);
    setMessage("");
    // Messaging between users requires a server relay; intentionally not sent in this starter build.
    setStatus("واجهة الشات جاهزة؛ يلزم تفعيل ترحيل الرسائل على السيرفر.");
  }

  return <main className="app">
    <header><div className="brand"><span className="logo">F</span><div><b>FLINCH</b><small>RELOADED</small></div></div><span className="online"><i/> تجربة أولية</span></header>
    <section className="hero"><p className="eyebrow">MEET • LAUGH • CONNECT</p><h1>قابل ناس جديدة<br/><em>في لحظة.</em></h1><p className="sub">محادثات فيديو عشوائية — خليك لطيف وخليها تجربة حلوة للطرفين.</p></section>
    <section className="workspace">
      <div className="videos">
        <div className="video remote"><video ref={remoteRef} autoPlay playsInline/><div className="video-label"><Users size={15}/> الشخص الآخر</div>{!connected && <div className="placeholder"><Video size={34}/><span>{status}</span></div>}</div>
        <div className="video local"><video ref={localRef} autoPlay muted playsInline/><div className="video-label"><Camera size={15}/> أنت</div>{!cameraOn && <div className="self-placeholder"><VideoOff size={25}/><span>الكاميرا متوقفة</span></div>}</div>
      </div>
      <div className="status"><span className={busy ? "pulse" : ""}/>{status}</div>
      <div className="controls">
        <button className="primary" onClick={find} disabled={busy}><Video size={18}/>{busy ? "جاري البحث..." : "ابدأ التعارف"}</button>
        <button className="secondary" onClick={enableCamera}><Camera size={18}/> تشغيل الكاميرا</button>
        <button className="skip" onClick={skip}><SkipForward size={18}/> التالي</button>
        <button className="report" onClick={report} title="إبلاغ"><Flag size={18}/></button>
      </div>
      <div className="settings">
        <label><Users size={16}/> أنا
          <select value={gender} onChange={e=>setGender(e.target.value)}><option value="unspecified">أفضل عدم التحديد</option><option value="man">رجل</option><option value="woman">امرأة</option></select>
        </label>
        <label><Users size={16}/> أقابل
          <select value={preference} onChange={e=>setPreference(e.target.value)}><option value="any">أي شخص</option><option value="man">رجال</option><option value="woman">نساء</option></select>
        </label>
        <label><Globe2 size={16}/> الدولة
          <select value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </label>
      </div>
      <form className="chat" onSubmit={sendMessage}><MessageCircle size={18}/><input value={message} onChange={e=>setMessage(e.target.value)} placeholder="اكتب رسالة (واجهة تجريبية)"/><button>إرسال</button></form>
      {chat.length > 0 && <div className="messages">{chat.map((m,i)=><p key={i}>{m.text}</p>)}</div>}
    </section>
    <section className="safety"><ShieldCheck size={20}/><div><b>الأمان والاحترام أولاً</b><p>التطبيق للبالغين 18+ فقط. لا تشارك بياناتك أو صوراً خاصة. استخدم الإبلاغ عند أي إساءة.</p></div></section>
    <footer>FLINCH RELOADED <span>نسخة تجريبية — ليست خدمة إنتاجية بعد</span></footer>
    <div className="consent"><label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> أؤكد أن عمري 18 سنة أو أكثر، وأوافق على قواعد الاستخدام واحترام الآخرين.</label></div>
  </main>;
}