import React, { useEffect, useState } from 'react';
import useReducedMotion from '../../hooks/useReducedMotion';

/** Types text in character by character; restarts whenever `text` changes. */
export default function Typewriter({ text, speed = 16, className = '' }) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(reduced ? text.length : 0);

  useEffect(() => {
    if (reduced) {
      setCount(text.length);
      return undefined;
    }
    setCount(0);
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, speed, reduced]);

  const done = count >= text.length;
  return (
    <span className={className}>
      {text.slice(0, count)}
      {!done && <span className="caret" aria-hidden="true" />}
    </span>
  );
}
