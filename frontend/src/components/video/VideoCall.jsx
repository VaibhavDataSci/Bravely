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

const VideoCard = ({ stream, isLocal, silent, label, initial }) => {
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
        <video ref={videoRef} autoPlay playsInline muted={isLocal || silent} style={{ transform: isLocal ? 'scaleX(-1)' : 'none' }} />
      ) : (
        <span className="bv-vc-avatar" aria-hidden="true">{initial}</span>
      )}
    </div>
  );
};

const ROOM_ERRORS = {
  room_full: 'This room is full.',
  room_closed: 'This room has closed.',
  invalid_room: 'This room link is not valid.',
  paused: 'You cannot meet new people right now, because of reports about your account. Private rooms still work.',
};

// `hold` turns the camera, the microphone and everyone's sound off for as long as it is true.
// `onPeople` gets everyone met in this call, in the order they arrived, including those who have left.
export const VideoCall = ({ roomId, userId, displayName, mode = 'mock', onEndCall, onRoomInfo, localLabel = 'You', partnerName, partnerLabel, extraControls, hold = false, onPeople }) => {
  const [localStream, setLocalStream] = useState(null);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [someoneLeft, setSomeoneLeft] = useState(false);
  const [refused, setRefused] = useState('');
  const [met, setMet] = useState([]); // [{ id, left }], so a number stays with the same person
  const [timer, setTimer] = useState('00:00');

  const socketRef = useRef();
  const peersRef = useRef({});
  const userVideoRef = useRef();
  const containerRef = useRef(null);
  const onRoomInfoRef = useRef(onRoomInfo);
  useEffect(() => { onRoomInfoRef.current = onRoomInfo; }, [onRoomInfo]);
  useEffect(() => { onPeople?.(met.map(({ id, left }, i) => ({ id, label: `Participant ${i + 1}${left ? ' (left)' : ''}` }))); }, [met, onPeople]);
  useEffect(() => {
    localStream?.getTracks().forEach((track) => { track.enabled = !hold && !(track.kind === 'audio' ? micMuted : camOff); });
  }, [localStream, hold, micMuted, camOff]);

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
    const socket = io(SOCKET_SERVER_URL, { auth: { token: getToken() } });
    socketRef.current = socket;
    const peers = {};
    peersRef.current = peers;

    // Kept here, not in state: cleanup must be able to stop the camera whenever it runs.
    let media = null;
    let gone = false;
    const stopMedia = () => media?.getTracks().forEach((track) => track.stop());

    socket.on('room:info', (info) => onRoomInfoRef.current?.(info));
    socket.on('error-message', (code) => {
      if (!ROOM_ERRORS[code]) return;
      setRefused(ROOM_ERRORS[code]);
      stopMedia();
      setLocalStream(null);
    });

    // Get Local Media
    navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then((stream) => {
      media = stream;
      // Permission can be granted after the person has already left the page.
      if (gone) { stopMedia(); return; }
      setLocalStream(stream);

      // Join Room Request after grabbing media
      socketRef.current.emit('join-room', { roomId });

      // Event: Existing Users
      socketRef.current.on('existing-users', (users) => {
        setMet((now) => [...now, ...users.map((id) => ({ id, left: false }))]);
        users.forEach(userID => {
          const peer = createPeer(userID, socketRef.current.id, stream);
          peersRef.current[userID] = peer;
        });
      });

      // Event: User Joined (We receive offer from them soon)
      socketRef.current.on('user-joined', (payload) => {
        setMet((now) => [...now, { id: payload.socketId, left: false }]);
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
        setSomeoneLeft(true);
        setMet((now) => now.map((p) => (p.id === id ? { ...p, left: true } : p)));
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
      if (gone) return;
      setMediaError(err?.name === 'NotAllowedError'
        ? 'Camera and microphone are blocked. Allow them in your browser settings, then reload this page.'
        : 'We could not start your camera or microphone. Check that no other app is using them, then reload.');
    });

    return () => {
      gone = true;
      clearInterval(timerRef.current);
      socket.disconnect();
      stopMedia();
      Object.values(peers).forEach((peer) => peer.close());
    };

  }, [addPeer, createPeer, roomId]);


  const toggleMic = () => setMicMuted((m) => !m);
  const toggleCam = () => setCamOff((c) => !c);
  
  const remoteEntries = Object.entries(remoteStreams);
  const myInitial = (displayName || userId || '?').charAt(0).toUpperCase();
  const totalUsers = remoteEntries.length + 1;

  const isMock = mode === 'mock';

  return (
    <div className="bv-vc">
      <div className="bv-vc-top">
        <span className="bv-badge">{isMock ? 'Peer interview' : 'Group discussion'}</span>
        {!refused && (
          <>
            <span className="bv-caption bv-num">{totalUsers} {totalUsers === 1 ? 'person' : 'people'} in room</span>
            <span className="bv-vc-timer bv-num" aria-label={`Call time ${timer}`}><i aria-hidden="true" />{timer}</span>
          </>
        )}
      </div>

      {mediaError && <p className="bv-alert bv-alert--error" role="alert" style={{ margin: '0 24px' }}>{mediaError}</p>}

      {refused ? (
        <div className="bv-vc-refused"><p className="bv-h2" role="alert">{refused}</p></div>
      ) : (
      <div className="bv-vc-grid" style={{ gridTemplateColumns: isMock ? 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))' : `repeat(${Math.min(3, Math.ceil(Math.sqrt(totalUsers)))}, minmax(0, 1fr))` }}>
        <VideoCard stream={camOff ? null : localStream} isLocal label={localLabel} initial={myInitial} />
        {remoteEntries.map(([id, stream]) => [id, stream, met.findIndex((p) => p.id === id) + 1]).map(([id, stream, n]) => (
          <VideoCard key={id} stream={stream} isLocal={false} silent={hold} label={isMock ? partnerLabel || 'Partner' : `Participant ${n}`} initial={partnerName ? partnerName.charAt(0).toUpperCase() : String(n)} />
        ))}
        {remoteEntries.length === 0 && (
          <div className="bv-vc-tile bv-vc-waiting">
            <span className="bv-vc-label">Waiting</span>
            {partnerName
              ? <p>{someoneLeft ? `${partnerName} left the call.` : `Waiting for ${partnerName}.`}</p>
              : <p>Waiting for {isMock ? 'your partner' : 'others'} to join.<br />Share the room link to invite them.</p>}
          </div>
        )}
      </div>
      )}

      <div className="bv-vc-dock">
        {!refused && (<>
        <button type="button" className="bv-vc-btn" data-off={micMuted} onClick={toggleMic} aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'} aria-pressed={micMuted} disabled={!localStream}>
          {micMuted ? <MicOff size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="bv-vc-btn" data-off={camOff} onClick={toggleCam} aria-label={camOff ? 'Turn camera on' : 'Turn camera off'} aria-pressed={camOff} disabled={!localStream}>
          {camOff ? <VideoOff size={20} aria-hidden="true" /> : <Video size={20} aria-hidden="true" />}
        </button>
        {extraControls}
        </>)}
        <button type="button" className="bv-btn bv-btn--danger bv-vc-end" onClick={onEndCall}><PhoneOff size={18} aria-hidden="true" /> <span>Leave</span></button>
      </div>

      <style>{`
        .bv-vc { display: flex; flex-direction: column; min-height: 0; height: 100%; }
        .bv-vc-top { display: flex; align-items: center; gap: 12px; padding: 16px 24px; }
        .bv-vc-timer { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--bv-border); font-size: 14px; color: var(--bv-t2); }
        .bv-vc-timer i { width: 7px; height: 7px; border-radius: 50%; background: var(--bv-error); }
        .bv-vc-grid { flex: 1; min-height: 0; display: grid; gap: 16px; padding: 8px 24px 16px; align-content: stretch; }
        .bv-vc-tile { position: relative; min-height: 200px; border-radius: var(--bv-r-xl); overflow: hidden; background: var(--bv-s1); border: 1px solid var(--bv-border-subtle); display: grid; place-items: center; }
        .bv-vc-tile video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .bv-vc-label { position: absolute; left: 12px; bottom: 12px; z-index: 1; height: 26px; display: inline-flex; align-items: center; padding: 0 10px; border-radius: 999px; background: rgba(14, 23, 20, 0.72); color: #fff; font-size: 14px; font-weight: 500; }
        .bv-vc-avatar { width: 88px; height: 88px; border-radius: 50%; display: grid; place-items: center; background: var(--bv-brand-solid); color: #fff; font-size: 34px; font-weight: 600; }
        .bv-vc-waiting { border-style: dashed; background: transparent; text-align: center; }
        .bv-vc-waiting p { font-size: 15px; line-height: 1.6; color: var(--bv-t3); padding: 0 24px; }
        .bv-vc-dock { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 12px; padding: 14px 24px 20px; }
        .bv-vc-btn { width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--bv-border); background: var(--bv-s2); color: var(--bv-t1); display: grid; place-items: center; cursor: pointer; transition: background-color var(--bv-fast) var(--bv-ease); }
        .bv-vc-btn:hover:not(:disabled) { background: var(--bv-s3); }
        .bv-vc-btn:disabled { opacity: .45; cursor: not-allowed; }
        .bv-vc-btn[data-off="true"] { background: color-mix(in srgb, var(--bv-error) 16%, var(--bv-s2)); color: var(--bv-error); border-color: color-mix(in srgb, var(--bv-error) 40%, transparent); }
        .bv-vc-end { height: 48px; padding: 0 20px; border-radius: 999px; color: #fff; }
        .bv-vc-refused { flex: 1; display: grid; place-items: center; padding: 24px; text-align: center; }
        @media (max-width: 1023px) {
          .bv-vc-grid { grid-auto-rows: minmax(0, 1fr); gap: 8px; padding: 0 16px 8px; }
          .bv-vc-tile { min-height: 0; }
          .bv-vc-top { padding: 12px 16px; }
          .bv-vc-dock { gap: 8px; padding: 8px 16px 12px; }
        }
        @media (max-width: 479px) {
          .bv-vc-end { width: 48px; padding: 0; }
          .bv-vc-end span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
        }
      `}</style>
    </div>
  );
};
