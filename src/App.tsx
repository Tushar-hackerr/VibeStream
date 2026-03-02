import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Video, 
  VideoOff, 
  Mic, 
  MicOff, 
  Send, 
  Users, 
  MessageSquare, 
  X, 
  Share2,
  PhoneOff, 
  Shield, 
  Lock,
  Sparkles,
  ArrowRight
} from 'lucide-react';
import { useSocket } from './hooks/useSocket';
import { cn } from './lib/utils';

// Simple WebRTC Peer implementation for the demo
class Peer {
  pc: RTCPeerConnection;
  stream: MediaStream;
  onSignal: (signal: any) => void;
  onStream: (stream: MediaStream) => void;

  constructor(stream: MediaStream, onSignal: (signal: any) => void, onStream: (stream: MediaStream) => void) {
    this.stream = stream;
    this.onSignal = onSignal;
    this.onStream = onStream;
    this.pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    this.stream.getTracks().forEach(track => this.pc.addTrack(track, this.stream));

    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.onSignal({ candidate: event.candidate });
      }
    };

    this.pc.ontrack = (event) => {
      this.onStream(event.streams[0]);
    };
  }

  async createOffer() {
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    this.onSignal({ sdp: this.pc.localDescription });
  }

  async handleSignal(signal: any) {
    if (signal.sdp) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      if (signal.sdp.type === 'offer') {
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        this.onSignal({ sdp: this.pc.localDescription });
      }
    } else if (signal.candidate) {
      await this.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
    }
  }

  destroy() {
    this.pc.close();
  }
}

export default function App() {
  const [inRoom, setInRoom] = useState(false);
  const [roomId, setRoomId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') || '';
  });
  const [userName, setUserName] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [message, setMessage] = useState('');
  const [directMessageTarget, setDirectMessageTarget] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const peersRef = useRef<Record<string, Peer>>({});
  const localStreamRef = useRef<MediaStream | null>(null);

  const { 
    users, 
    messages, 
    myId, 
    isLocked, 
    error: socketError, 
    onSignal: socketSignal, 
    sendMessage, 
    sendSignal,
    toggleLock 
  } = useSocket(
    inRoom ? roomId : '',
    userName
  );

  const [mediaError, setMediaError] = useState<string | null>(null);

  // Initialize local stream
  const initLocalStream = async () => {
    setMediaError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    } catch (err: any) {
      console.error("Error accessing media devices:", err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMediaError("Camera/Microphone access was denied. Please enable permissions in your browser settings and try again.");
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setMediaError("No camera or microphone found on your device.");
      } else {
        setMediaError("Could not access camera/microphone. Please ensure they are not being used by another app.");
      }
      return null;
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomId || !userName) return;
    const stream = await initLocalStream();
    if (stream) {
      setInRoom(true);
    }
  };

  // Handle incoming signals from socket
  useEffect(() => {
    if (socketSignal) {
      const { senderId, signal } = socketSignal;
      if (peersRef.current[senderId]) {
        peersRef.current[senderId].handleSignal(signal);
      } else if (localStreamRef.current) {
        // Create peer if it doesn't exist (for incoming offer)
        const peer = new Peer(
          localStreamRef.current,
          (s) => sendSignal(senderId, s),
          (stream) => setRemoteStreams(prev => ({ ...prev, [senderId]: stream }))
        );
        peersRef.current[senderId] = peer;
        peer.handleSignal(signal);
      }
    }
  }, [socketSignal, sendSignal]);

  // Create peers for new users
  useEffect(() => {
    if (inRoom && localStreamRef.current) {
      users.forEach(user => {
        if (user.id !== myId && !peersRef.current[user.id]) {
          const peer = new Peer(
            localStreamRef.current,
            (s) => sendSignal(user.id, s),
            (stream) => setRemoteStreams(prev => ({ ...prev, [user.id]: stream }))
          );
          peersRef.current[user.id] = peer;
          peer.createOffer();
        }
      });
    }
  }, [users, inRoom, myId, sendSignal]);

  const toggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => track.enabled = !track.enabled);
      setIsMuted(!isMuted);
    }
  };

  const toggleVideo = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => track.enabled = !track.enabled);
      setIsVideoOff(!isVideoOff);
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim()) {
      sendMessage(message, directMessageTarget || undefined);
      setMessage('');
    }
  };

  const leaveRoom = () => {
    window.location.reload();
  };

  const shareToWhatsApp = () => {
    const shareUrl = `${window.location.origin}?room=${roomId}`;
    const text = `Hey! Join my private video call on VibeStream. Room ID: ${roomId}\n\nJoin here: ${shareUrl}`;
    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(whatsappUrl, '_blank');
  };

  if (!inRoom) {
    return (
      <div className="min-h-screen bg-[#050505] text-white flex flex-col items-center justify-center p-6 font-sans">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-md w-full"
        >
          <div className="flex items-center gap-3 mb-8 justify-center">
            <div className="w-12 h-12 bg-emerald-500 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Video className="text-black" size={28} />
            </div>
            <h1 className="text-4xl font-bold tracking-tighter">VibeStream</h1>
          </div>

          <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-3xl backdrop-blur-xl shadow-2xl">
            <div className="flex items-center gap-2 text-zinc-400 mb-6 text-sm font-medium uppercase tracking-widest">
              <Shield size={14} className="text-emerald-500" />
              <span>Privacy First Connection</span>
            </div>

            <form onSubmit={handleJoin} className="space-y-4">
              {(mediaError || socketError) && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-xs leading-relaxed"
                >
                  {mediaError || socketError}
                </motion.div>
              )}
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2 ml-1">Your Name</label>
                <input 
                  type="text" 
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="e.g. Alex"
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-2xl px-5 py-4 focus:outline-none focus:border-emerald-500 transition-all placeholder:text-zinc-600"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-500 uppercase tracking-wider mb-2 ml-1">Room ID</label>
                <input 
                  type="text" 
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  placeholder="Enter or create room ID"
                  className="w-full bg-zinc-800/50 border border-zinc-700 rounded-2xl px-5 py-4 focus:outline-none focus:border-emerald-500 transition-all placeholder:text-zinc-600 font-mono"
                  required
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold py-4 rounded-2xl transition-all flex items-center justify-center gap-2 group mt-4"
              >
                Start Vibing
                <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </button>
            </form>
          </div>

          <div className="mt-12 grid grid-cols-2 gap-4">
            <div className="p-4 bg-zinc-900/30 border border-zinc-800/50 rounded-2xl flex flex-col gap-2">
              <Lock size={20} className="text-emerald-500" />
              <h3 className="font-semibold text-sm">P2P Encrypted</h3>
              <p className="text-xs text-zinc-500">Your data never touches our servers.</p>
            </div>
            <div className="p-4 bg-zinc-900/30 border border-zinc-800/50 rounded-2xl flex flex-col gap-2">
              <Sparkles size={20} className="text-emerald-500" />
              <h3 className="font-semibold text-sm">HD Quality</h3>
              <p className="text-xs text-zinc-500">Crystal clear video and spatial audio.</p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-screen bg-[#0a0a0a] text-white flex overflow-hidden font-sans">
      {/* Main Video Area */}
      <div className="flex-1 relative flex flex-col">
        {/* Header */}
        <div className="absolute top-0 left-0 right-0 p-6 z-20 flex justify-between items-center bg-gradient-to-b from-black/60 to-transparent">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center">
              <Video className="text-black" size={20} />
            </div>
            <div>
              <h2 className="font-bold tracking-tight">Room: {roomId}</h2>
              <p className="text-[10px] text-emerald-500 font-mono uppercase tracking-widest flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                {isLocked ? "Room Locked (Private)" : "Secure Connection Active"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={shareToWhatsApp}
              className="p-3 bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 rounded-xl hover:bg-emerald-500/20 transition-all flex items-center gap-2"
              title="Invite via WhatsApp"
            >
              <Share2 size={20} />
              <span className="text-xs font-bold hidden sm:inline">Invite</span>
            </button>
            <button 
              onClick={() => toggleLock(!isLocked)}
              className={cn(
                "p-3 rounded-xl transition-all",
                isLocked ? "bg-red-500 text-white" : "bg-zinc-800 text-white hover:bg-zinc-700"
              )}
              title={isLocked ? "Unlock Room" : "Lock Room"}
            >
              {isLocked ? <Lock size={20} /> : <Shield size={20} />}
            </button>
            <button 
              onClick={() => setChatOpen(!chatOpen)}
              className={cn(
                "p-3 rounded-xl transition-all",
                chatOpen ? "bg-emerald-500 text-black" : "bg-zinc-800 text-white hover:bg-zinc-700"
              )}
            >
              <MessageSquare size={20} />
            </button>
            <button className="p-3 bg-zinc-800 rounded-xl hover:bg-zinc-700 transition-all">
              <Users size={20} />
            </button>
          </div>
        </div>

        {/* Video Grid */}
        <div className="flex-1 p-6 pt-24 pb-32 grid gap-4 auto-rows-fr" style={{
          gridTemplateColumns: `repeat(auto-fit, minmax(${Object.keys(remoteStreams).length > 0 ? '45%' : '100%'}, 1fr))`
        }}>
          {/* Local Video */}
          <div className="relative rounded-3xl overflow-hidden bg-zinc-900 border border-zinc-800 group shadow-2xl">
            <video 
              ref={localVideoRef} 
              autoPlay 
              muted 
              playsInline 
              className={cn("w-full h-full object-cover", isVideoOff && "hidden")}
            />
            {isVideoOff && (
              <div className="w-full h-full flex items-center justify-center bg-zinc-900">
                <div className="w-24 h-24 rounded-full bg-zinc-800 flex items-center justify-center text-4xl font-bold text-zinc-600">
                  {userName[0]}
                </div>
              </div>
            )}
            <div className="absolute bottom-4 left-4 px-3 py-1.5 bg-black/40 backdrop-blur-md rounded-lg text-xs font-medium border border-white/10">
              You {isMuted && "(Muted)"}
            </div>
          </div>

          {/* Remote Videos */}
          {Object.entries(remoteStreams).map(([id, stream]) => (
            <div 
              key={id} 
              onClick={() => setDirectMessageTarget(directMessageTarget === id ? null : id)}
              className={cn(
                "relative rounded-3xl overflow-hidden bg-zinc-900 border transition-all cursor-pointer shadow-2xl",
                directMessageTarget === id ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-zinc-800"
              )}
            >
              <video 
                autoPlay 
                playsInline 
                ref={el => {
                  if (el) el.srcObject = stream;
                }}
                className="w-full h-full object-cover"
              />
              <div className="absolute bottom-4 left-4 px-3 py-1.5 bg-black/40 backdrop-blur-md rounded-lg text-xs font-medium border border-white/10 flex items-center gap-2">
                {users.find(u => u.id === id)?.name || "Remote User"}
                {directMessageTarget === id && <span className="text-[10px] bg-emerald-500 text-black px-1.5 rounded uppercase font-bold">DM Mode</span>}
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-4 px-8 py-4 bg-zinc-900/80 backdrop-blur-2xl border border-zinc-800 rounded-3xl shadow-2xl z-20">
          <button 
            onClick={toggleMute}
            className={cn(
              "p-4 rounded-2xl transition-all",
              isMuted ? "bg-red-500/20 text-red-500 border border-red-500/50" : "bg-zinc-800 text-white hover:bg-zinc-700"
            )}
          >
            {isMuted ? <MicOff size={24} /> : <Mic size={24} />}
          </button>
          <button 
            onClick={toggleVideo}
            className={cn(
              "p-4 rounded-2xl transition-all",
              isVideoOff ? "bg-red-500/20 text-red-500 border border-red-500/50" : "bg-zinc-800 text-white hover:bg-zinc-700"
            )}
          >
            {isVideoOff ? <VideoOff size={24} /> : <Video size={24} />}
          </button>
          <div className="w-px h-8 bg-zinc-800 mx-2" />
          <button 
            onClick={leaveRoom}
            className="p-4 bg-red-500 hover:bg-red-600 text-white rounded-2xl transition-all shadow-lg shadow-red-500/20"
          >
            <PhoneOff size={24} />
          </button>
        </div>
      </div>

      {/* Chat Sidebar */}
      <AnimatePresence>
        {chatOpen && (
          <motion.div 
            initial={{ x: 400 }}
            animate={{ x: 0 }}
            exit={{ x: 400 }}
            className="w-96 bg-zinc-900 border-l border-zinc-800 flex flex-col shadow-2xl z-30"
          >
            <div className="p-6 border-bottom border-zinc-800 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-lg">
                  {directMessageTarget ? `Chat with ${users.find(u => u.id === directMessageTarget)?.name}` : "Live Chat"}
                </h3>
                {directMessageTarget && (
                  <button 
                    onClick={() => setDirectMessageTarget(null)}
                    className="text-[10px] text-emerald-500 uppercase font-bold tracking-widest hover:underline"
                  >
                    Switch to Group Chat
                  </button>
                )}
              </div>
              <button onClick={() => setChatOpen(false)} className="text-zinc-500 hover:text-white">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {messages.filter(msg => {
                if (directMessageTarget) {
                  // Show only messages between me and target
                  return (msg.userId === myId && (msg as any).targetId === directMessageTarget) || 
                         (msg.userId === directMessageTarget && (msg as any).targetId === myId);
                }
                // Show only group messages
                return !(msg as any).targetId;
              }).map((msg, i) => (
                <div key={i} className={cn(
                  "flex flex-col gap-1",
                  msg.userId === myId ? "items-end" : "items-start"
                )}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-tighter">
                      {msg.userId === myId ? "You" : msg.name}
                    </span>
                    <span className="text-[10px] text-zinc-600">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className={cn(
                    "px-4 py-2.5 rounded-2xl text-sm max-w-[85%]",
                    msg.userId === myId 
                      ? "bg-emerald-500 text-black font-medium rounded-tr-none" 
                      : "bg-zinc-800 text-zinc-200 rounded-tl-none"
                  )}>
                    {msg.text}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSendMessage} className="p-6 border-t border-zinc-800">
              <div className="relative">
                <input 
                  type="text" 
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={directMessageTarget ? "Send private message..." : "Type a message..."}
                  className={cn(
                    "w-full bg-zinc-800 border rounded-2xl pl-5 pr-12 py-4 focus:outline-none transition-all text-sm",
                    directMessageTarget ? "border-emerald-500" : "border-zinc-700 focus:border-emerald-500"
                  )}
                />
                <button 
                  type="submit"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2.5 bg-emerald-500 text-black rounded-xl hover:bg-emerald-400 transition-all"
                >
                  <Send size={18} />
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
