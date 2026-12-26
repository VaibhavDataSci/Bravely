"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { createVoice } from './voice';

/**
 * An interviewer's voice, tied to the 3D person showing it.
 * Give `face` to <InterviewerStage face={face} />: lips follow whatever is being said, even if the model loads mid-sentence.
 */
export function useInterviewerVoice(person) {
  const [speaking, setSpeaking] = useState(false);
  const face = useRef({ model: null, speech: null });
  const voice = useRef(null);

  useEffect(() => {
    const f = face.current;
    voice.current = createVoice(person, {
      onChange: setSpeaking,
      onSpeech: (cues, clock, text) => { f.speech = cues ? [cues, clock, text] : null; f.model?.speak(cues, clock, text); },
    });
    // Late timers on the page must not start a voice after the user has left.
    return () => { voice.current?.stop(); voice.current = null; };
  }, [person]);

  const say = useCallback((...lines) => voice.current?.say(...lines), []);
  const stop = useCallback(() => voice.current?.stop(), []);
  return { say, stop, speaking, face };
}
