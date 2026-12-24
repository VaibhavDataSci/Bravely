"use client";
import React, { useEffect, useRef, useState, useCallback } from 'react';
import io from 'socket.io-client';
import { getToken } from '../../lib/api';
import { Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react';

const SOCKET_SERVER_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const VideoCard = ({ stream, isLocal, label, initial }) => {
  const videoRef = useRef();

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="bv-vc-tile">
      <span className="bv-vc-label">{label}</span>
      {stream ? (
        <video ref={videoRef} autoPlay playsInline muted={isLocal} style={{ transform: isLocal ? 'scaleX(-1)' : 'none' }} />
      ) : (
        <span className="bv-vc-avatar" aria-hidden="true">{initial}</span>
      )}
    </div>
  );
};

export const VideoCall = ({ roomId, userId, displayName, mode = 'mock', onEndCall }) => {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [timer, setTimer] = useState('00:00');

  const socketRef = useRef();
  const peersRef = useRef({});
  const userVideoRef = useRef();
  const containerRef = useRef(null);

  const timerRef = useRef()
  const timeVal = useRef(0)

  const createPeer = useCallback((userToSignal, callerID, stream) => {
    const peer = new RTCPeerConnection(ICE_SERVERS);

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current.emit('ice-candidate', {
          target: userToSignal,
          caller: callerID,
          candidate: event.candidate
        });
      }
    };

    stream.getTracks().forEach(track => peer.addTrack(track, stream));

    peer.createOffer().then(offer => {
      peer.setLocalDescription(offer);
      socketRef.current.emit('offer', {
        target: userToSignal,
        caller: callerID,
        sdp: offer
      });
    });

    peer.ontrack = (event) => {
      setRemoteStreams(prev => ({
         ...prev,
         [userToSignal]: event.streams[0]
      }));
    };

    return peer;
  }, []);

  const addPeer = useCallback((callerID, stream) => {
    const peer = new RTCPeerConnection(ICE_SERVERS);
    
    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current.emit('ice-candidate', {
           target: callerID,
           caller: socketRef.current.id,
           candidate: event.candidate
        });
      }
    };

    stream.getTracks().forEach(track => peer.addTrack(track, stream));

    peer.ontrack = (event) => {
      setRemoteStreams(prev => ({
         ...prev,
         [callerID]: event.streams[0]
      }));
    };

    return peer;
  }, []);

  useEffect(() => {
    // Timer Logic
    timerRef.current = setInterval(() => {
      timeVal.current += 1
      const m = Math.floor(timeVal.current / 60).toString().padStart(2, '0')
      const s = (timeVal.current % 60).toString().padStart(2, '0')
      setTimer(`${m}:${s}`)
    }, 1000)

    // Init Socket
    // The server rejects sockets without a valid session token.
    socketRef.current = io(SOCKET_SERVER_URL, { auth: { token: getToken() } });
    
    // Get Local Media
    navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((stream) => {
      setLocalStream(stream);

      // Join Room Request after grabbing media
      socketRef.current.emit('join-room', { roomId, userId });

      // Event: Existing Users
      socketRef.current.on('existing-users', (users) => {
        users.forEach(userID => {
          const peer = createPeer(userID, socketRef.current.id, stream);
          peersRef.current[userID] = peer;
        });
      });

      // Event: User Joined (We receive offer from them soon)
      socketRef.current.on('user-joined', (payload) => {
        const peer = addPeer(payload.socketId, stream);
        peersRef.current[payload.socketId] = peer;
      });

      // Event: Receiving Offer
      socketRef.current.on('offer', (payload) => {
        const peer = peersRef.current[payload.caller];
        if (peer) {
          peer.setRemoteDescription(new RTCSessionDescription(payload.sdp)).then(() => {
            peer.createAnswer().then(answer => {
              peer.setLocalDescription(answer);
              socketRef.current.emit('answer', {
                target: payload.caller,
                caller: socketRef.current.id,
                sdp: answer
              });
            });
          });
        } else {
           const newPeer = addPeer(payload.caller, stream);
           peersRef.current[payload.caller] = newPeer;
           newPeer.setRemoteDescription(new RTCSessionDescription(payload.sdp)).then(() => {
            newPeer.createAnswer().then(answer => {
              newPeer.setLocalDescription(answer);
              socketRef.current.emit('answer', {
                target: payload.caller,
                caller: socketRef.current.id,
                sdp: answer
              });
            });
          });
        }
      });

      // Event: Receiving Answer
      socketRef.current.on('answer', (payload) => {
        const peer = peersRef.current[payload.caller];
        if (peer) {
          peer.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        }
      });

      // Event: Receiving ICE Candidate
      socketRef.current.on('ice-candidate', (payload) => {
         const peer = peersRef.current[payload.caller];
         if (peer && payload.candidate) {
            peer.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(e => console.error(e));
         }
      });

      // Event: User Left
      socketRef.current.on('user-left', (id) => {
        if (peersRef.current[id]) {
          peersRef.current[id].close();
          delete peersRef.current[id];
        }
        setRemoteStreams(prev => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      });
    }).catch(err => {
      setMediaError(err?.name === 'NotAllowedError'
        ? 'Camera and microphone are blocked. Allow them in your browser settings, then reload this page.'
        : 'We could not start your camera or microphone. Check that no other app is using them, then reload.');
    });

    return () => {
      clearInterval(timerRef.current);
      socketRef.current.disconnect();
      if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
      }
      Object.keys(peersRef.current).forEach(id => {
         peersRef.current[id].close();
      });
    };
   
  }, [addPeer, createPeer, roomId]);


  const toggleMic = () => {
    if (localStream) {
      localStream.getAudioTracks()[0].enabled = !localStream.getAudioTracks()[0].enabled;
      setMicMuted(!localStream.getAudioTracks()[0].enabled);
    }
  };

  const toggleCam = () => {
    if (localStream) {
      localStream.getVideoTracks()[0].enabled = !localStream.getVideoTracks()[0].enabled;
      setCamOff(!localStream.getVideoTracks()[0].enabled);
    }
  };
  
  const remoteEntries = Object.entries(remoteStreams);
  const myInitial = (displayName || userId || '?').charAt(0).toUpperCase();
  const totalUsers = remoteEntries.length + 1;

  const isMock = mode === 'mock';

  return (
    <div className="bv-vc">
      <div className="bv-vc-top">
        <span className="bv-badge">{isMock ? 'Peer interview' : 'Group discussion'}</span>
        <span className="bv-caption bv-num">{totalUsers} {totalUsers === 1 ? 'person' : 'people'} in room</span>
        <span className="bv-vc-timer bv-num" aria-label={`Call time ${timer}`}><i aria-hidden="true" />{timer}</span>
      </div>

      {mediaError && <p className="bv-alert bv-alert--error" role="alert" style={{ margin: '0 24px' }}>{mediaError}</p>}

      <div className="bv-vc-grid" style={{ gridTemplateColumns: isMock ? 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))' : `repeat(${Math.min(3, Math.ceil(Math.sqrt(totalUsers)))}, minmax(0, 1fr))` }}>
        <VideoCard stream={camOff ? null : localStream} isLocal label={isMock ? 'You' : 'You'} initial={myInitial} />
        {remoteEntries.map(([id, stream], idx) => (
          <VideoCard key={id} stream={stream} isLocal={false} label={isMock ? 'Partner' : `Participant ${idx + 1}`} initial={String(idx + 1)} />
        ))}
        {remoteEntries.length === 0 && (
          <div className="bv-vc-tile bv-vc-waiting">
            <span className="bv-vc-label">Waiting</span>
            <p>Waiting for {isMock ? 'your partner' : 'others'} to join.<br />Share the room link to invite them.</p>
          </div>
        )}
      </div>

      <div className="bv-vc-dock">
        <button type="button" className="bv-vc-btn" data-off={micMuted} onClick={toggleMic} aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={micMuted} disabled={!localStream}>
          {micMuted ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="bv-vc-btn" data-off={camOff} onClick={toggleCam} aria-label={camOff ? 'Turn camera on' : 'Turn camera off'} aria-pressed={camOff} disabled={!localStream}>
          {camOff ? <VideoOff size={20} aria-hidden="true" /> : <Video size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="bv-btn bv-btn--danger bv-vc-end" onClick={onEndCall}><PhoneOff size={18} aria-hidden="true" /> Leave</button>
      </div>

      <style>{`
        .bv-vc { display: flex; flex-direction: column; min-height: 0; height: 100%; }
        .bv-vc-top { display: flex; align-items: center; gap: 12px; padding: 16px 24px; }
        .bv-vc-timer { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--bv-border); font-size: 13px; color: var(--bv-t2); }
        .bv-vc-timer i { width: 7px; height: 7px; border-radius: 50%; background: var(--bv-error); }
        .bv-vc-grid { flex: 1; min-height: 0; display: grid; gap: 16px; padding: 8px 24px 16px; align-content: stretch; }
        .bv-vc-tile { position: relative; min-height: 200px; border-radius: var(--bv-r-xl); overflow: hidden; background: var(--bv-s1); border: 1px solid var(--bv-border-subtle); display: grid; place-items: center; }
        .bv-vc-tile video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .bv-vc-label { position: absolute; left: 12px; bottom: 12px; z-index: 1; height: 26px; display: inline-flex; align-items: center; padding: 0 10px; border-radius: 999px; background: rgba(14, 23, 20, 0.72); color: #fff; font-size: 12px; font-weight: 500; }
        .bv-vc-avatar { width: 88px; height: 88px; border-radius: 50%; display: grid; place-items: center; background: var(--bv-brand-solid); color: #fff; font-size: 34px; font-weight: 600; }
        .bv-vc-waiting { border-style: dashed; background: transparent; text-align: center; }
        .bv-vc-waiting p { font-size: 14px; line-height: 1.6; color: var(--bv-t3); padding: 0 24px; }
        .bv-vc-dock { display: flex; justify-content: center; align-items: center; gap: 12px; padding: 14px 24px 20px; }
        .bv-vc-btn { width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--bv-border); background: var(--bv-s2); color: var(--bv-t1); display: grid; place-items: center; cursor: pointer; transition: background-color var(--bv-fast) var(--bv-ease); }
        .bv-vc-btn:hover:not(:disabled) { background: var(--bv-s3); }
        .bv-vc-btn:disabled { opacity: .45; cursor: not-allowed; }
        .bv-vc-btn[data-off="true"] { background: color-mix(in srgb, var(--bv-error) 16%, var(--bv-s2)); color: var(--bv-error); border-color: color-mix(in srgb, var(--bv-error) 40%, transparent); }
        .bv-vc-end { height: 48px; padding: 0 20px; border-radius: 999px; color: #fff; }
      `}</style>
    </div>
  );
};
